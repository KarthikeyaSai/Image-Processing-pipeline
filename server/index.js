const express = require('express');
const multer = require('multer');
const cors = require('cors');
const AdmZip = require('adm-zip');
const { spawn, execSync } = require('child_process');
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = 3001;

app.use(cors());
app.use(express.json());

// --- Configuration ---
const PROJECT_ROOT = path.resolve(__dirname, '..');
const JAR_PATH = path.join(PROJECT_ROOT, 'target', 'spark-project-1.0.jar');
const MODELS_ROOT = path.join(PROJECT_ROOT, 'models');
const UPLOAD_DIR = path.join(__dirname, 'uploads');
const DATASET_DIR = path.join(UPLOAD_DIR, 'dataset');

// HDFS Configuration
const HDFS_BASE_URI = "hdfs://localhost:9000";
const HDFS_PROJECT_ROOT = "/pneumonia_project";

// Ensure directories exist
if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR);
if (!fs.existsSync(DATASET_DIR)) fs.mkdirSync(DATASET_DIR);
if (!fs.existsSync(MODELS_ROOT)) fs.mkdirSync(MODELS_ROOT, { recursive: true });

// Multer Setup
const storage = multer.diskStorage({
    destination: (req, file, cb) => cb(null, UPLOAD_DIR),
    filename: (req, file, cb) => cb(null, Date.now() + '-' + file.originalname)
});
const upload = multer({ storage });

// --- Helper: Get Java Classpath ---
function getClasspath() {
    try {
        const cp = execSync('mvn -q dependency:build-classpath -Dmdep.outputFile=/dev/stdout', {
            cwd: PROJECT_ROOT,
            encoding: 'utf-8'
        }).trim();
        return `${JAR_PATH}:${cp}`;
    } catch (e) {
        console.error('Failed to get classpath:', e);
        throw e;
    }
}

let CACHED_CLASSPATH = "";
try {
    CACHED_CLASSPATH = getClasspath();
    console.log("Classpath loaded.");
} catch (e) {
    console.error("Could not load classpath on startup.");
}

// --- Routes ---

/**
 * GET /api/models
 * List all available trained models
 */
app.get('/api/models', (req, res) => {
    try {
        const items = fs.readdirSync(MODELS_ROOT);
        // Filter for directories only
        const models = items.filter(item => {
            return fs.statSync(path.join(MODELS_ROOT, item)).isDirectory();
        });
        // Sort by newest first
        const sortedModels = models.map(name => ({
            name,
            time: fs.statSync(path.join(MODELS_ROOT, name)).mtime.getTime()
        })).sort((a, b) => b.time - a.time).map(i => i.name);

        res.json({ success: true, models: sortedModels });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

/**
 * POST /api/train
 * Upload a ZIP file containing /NORMAL and /PNEUMONIA folders
 */
app.post('/api/train', upload.single('dataset'), async (req, res) => {
    if (!req.file) return res.status(400).json({ error: 'No file uploaded' });

    console.log(`Received training dataset: ${req.file.path}`);
    
    try {
        // 1. Unzip Locally
        const zip = new AdmZip(req.file.path);
        if (fs.existsSync(DATASET_DIR)) {
             fs.rmSync(DATASET_DIR, { recursive: true, force: true });
        }
        fs.mkdirSync(DATASET_DIR);
        zip.extractAllTo(DATASET_DIR, true);

        // 2. Determine Local Training Path
        let localTrainPath = DATASET_DIR;
        const contents = fs.readdirSync(DATASET_DIR);
        if (contents.length === 1 && fs.statSync(path.join(DATASET_DIR, contents[0])).isDirectory()) {
             localTrainPath = path.join(DATASET_DIR, contents[0]);
        }

        // 3. Determine Model Name
        let modelName;
        if (req.body.customModelName && req.body.customModelName.trim() !== "") {
            modelName = req.body.customModelName.trim().replace(/[^a-zA-Z0-9-_]/g, '_');
        } else {
            const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
            modelName = `model_${timestamp}`;
        }
        
        // 4. HDFS Operations
        const timestamp = Date.now();
        const hdfsDataPath = `${HDFS_PROJECT_ROOT}/data/${timestamp}`;
        const hdfsModelPath = `${HDFS_PROJECT_ROOT}/models/${modelName}`;
        const hdfsFullModelURI = `${HDFS_BASE_URI}${hdfsModelPath}`;
        const hdfsFullDataURI = `${HDFS_BASE_URI}${hdfsDataPath}`;

        console.log("--- HDFS UPLOAD STAGE ---");
        try {
            execSync(`hdfs dfs -mkdir -p ${hdfsDataPath}`);
            console.log(`Created HDFS dir: ${hdfsDataPath}`);
            
            // Upload all contents of localTrainPath to hdfsDataPath
            // Note: localTrainPath/* ensures we put the CONTENTS inside the HDFS folder
            execSync(`hdfs dfs -put ${localTrainPath}/* ${hdfsDataPath}/`);
            console.log(`Uploaded data to HDFS: ${hdfsDataPath}`);
        } catch (hdfsErr) {
            console.error("HDFS Error:", hdfsErr);
            return res.status(500).json({
                success: false, 
                message: 'HDFS Upload Failed. Ensure Hadoop is running.',
                logs: hdfsErr.message 
            });
        }

        console.log(`Training on HDFS path: ${hdfsFullDataURI}`);
        console.log(`Saving model to HDFS: ${hdfsFullModelURI}`);

        const cp = CACHED_CLASSPATH || getClasspath();
        
        const javaProcess = spawn('java', [
            '--add-opens=java.base/sun.nio.ch=ALL-UNNAMED',
            '--add-opens=java.base/java.io=ALL-UNNAMED',
            '-cp', cp,
            'ImageProcessor',
            'train',
            hdfsFullDataURI,   // Input: HDFS
            hdfsFullModelURI   // Output: HDFS
        ]);

        let outputLog = "";
        javaProcess.stdout.on('data', (data) => {
            outputLog += data.toString();
            process.stdout.write(`[SPARK] ${data}`);
        });
        javaProcess.stderr.on('data', (data) => process.stderr.write(`[SPARK ERR] ${data}`));

        javaProcess.on('close', (code) => {
            if (code === 0) {
                // 5. Sync Model Back to Local
                console.log("--- SYNC STAGE ---");
                try {
                    const localModelPath = path.join(MODELS_ROOT, modelName);
                    // Remove if exists (re-training same name)
                    if (fs.existsSync(localModelPath)) {
                        fs.rmSync(localModelPath, { recursive: true, force: true });
                    }
                    
                    execSync(`hdfs dfs -get ${hdfsModelPath} ${MODELS_ROOT}/`);
                    console.log(`Synced model to local: ${localModelPath}`);
                    
                    res.json({
                        success: true, 
                        message: 'Model trained on HDFS & synced locally!', 
                        modelName: modelName,
                        logs: outputLog 
                    });
                } catch (syncErr) {
                    console.error("Sync Error:", syncErr);
                    res.status(200).json({ // Training succeeded, sync failed (partial success)
                        success: true, 
                        message: 'Training Success, but failed to sync model to local disk.',
                        modelName: modelName,
                        logs: outputLog + "\n[Error] Sync failed: " + syncErr.message
                    });
                }
            } else {
                res.status(500).json({ success: false, message: 'Training failed', code, logs: outputLog });
            }
        });

    } catch (err) {
        console.error(err);
        res.status(500).json({ error: err.message });
    }
});

/**
 * POST /api/predict
 * Upload a single image + modelName
 */
app.post('/api/predict', upload.single('image'), (req, res) => {
    if (!req.file) return res.status(400).json({ error: 'No image uploaded' });

    // Get model name from body (multer handles text fields too)
    const modelName = req.body.modelName;
    
    if (!modelName) {
        return res.status(400).json({ success: false, message: "No model selected." });
    }

    const targetModelPath = path.join(MODELS_ROOT, modelName);

    if (!fs.existsSync(targetModelPath)) {
        return res.status(400).json({
            success: false, 
            message: `Model '${modelName}' not found locally. (Did HDFS sync fail?)` 
        });
    }

    console.log(`Predicting using model: ${modelName}`);

    try {
        const cp = CACHED_CLASSPATH || getClasspath();

        const javaProcess = spawn('java', [
            '--add-opens=java.base/sun.nio.ch=ALL-UNNAMED',
            '--add-opens=java.base/java.io=ALL-UNNAMED',
            '-cp', cp,
            'ImageProcessor',
            'predict',
            targetModelPath, // Predicts using local copy
            req.file.path
        ]);

        let outputBuffer = "";
        
        javaProcess.stdout.on('data', (data) => outputBuffer += data.toString());
        javaProcess.stderr.on('data', (data) => process.stderr.write(`[SPARK ERR] ${data}`));

        javaProcess.on('close', (code) => {
            if (code === 0) {
                const resultMatch = outputBuffer.match(/RESULT:\s+(.*)/);
                const confMatch = outputBuffer.match(/CONFIDENCE:\s+(.*)/);
                const imageMatch = outputBuffer.match(/PROCESSED_IMAGE:\s+(.*)/);

                if (resultMatch) {
                    res.json({
                        success: true,
                        result: resultMatch[1].trim(),
                        confidence: confMatch ? parseFloat(confMatch[1]) : 0.0,
                        processedImage: imageMatch ? imageMatch[1].trim() : null,
                        usedModel: modelName
                    });
                } else {
                    res.status(500).json({ success: false, error: "Could not parse Spark output", logs: outputBuffer });
                }
            } else {
                res.status(500).json({ success: false, error: "Spark Process Failed", logs: outputBuffer });
            }
        });

    } catch (err) {
        console.error(err);
        res.status(500).json({ error: err.message });
    }
});

app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
    console.log(`HDFS Base: ${HDFS_BASE_URI}${HDFS_PROJECT_ROOT}`);
});