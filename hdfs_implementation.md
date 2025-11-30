# HDFS Integration Plan

## Objective
Modify the current Node.js backend to utilize the Hadoop Distributed File System (HDFS) for storing training data and saving trained models, replacing the current local file system approach.

## Prerequisites
*   Apache Hadoop (HDFS) must be installed and running (`start-dfs.sh`).
*   The `hdfs` command-line tool must be accessible in the system `PATH`.
*   Default NameNode URI: `hdfs://localhost:9000` (Standard default).

## Architecture Changes

### 1. Backend Logic (`server/index.js`)

The `/api/train` endpoint will be refactored to include an "HDFS Upload" stage.

#### Current Workflow (Local FS):
1.  **Upload:** ZIP file saved to `server/uploads/`.
2.  **Extract:** ZIP content extracted to `server/uploads/dataset/`.
3.  **Train:** Spark Job triggered pointing to `server/uploads/dataset/`.
4.  **Save:** Model saved to local `models/` directory.

#### New Workflow (HDFS):
1.  **Upload & Extract:** (Same as above) - We still need to unzip locally first.
2.  **HDFS Stage:**
    *   Generate a unique HDFS path (e.g., `/pneumonia_project/data/<timestamp>`).
    *   Execute shell command: `hdfs dfs -mkdir -p <hdfs_path>`
    *   Execute shell command: `hdfs dfs -put server/uploads/dataset/* <hdfs_path>`
3.  **Train:**
    *   Trigger Spark Job pointing to `hdfs://localhost:9000<hdfs_path>`.
    *   Set output model path to `hdfs://localhost:9000/pneumonia_project/models/<timestamp>`.
4.  **Sync (Optional but Recommended):**
    *   If the "Predict" feature needs to use this new model immediately, we must pull the model *back* from HDFS to the local server.
    *   Execute: `hdfs dfs -get <hdfs_model_path> <local_model_path>`.

### 2. Java Spark Application (`ImageProcessor.java`)
*   **No Code Changes Required.**
*   The application is already designed to accept input/output paths via command-line arguments. It seamlessly supports `hdfs://` URIs provided by the backend.

### 3. Frontend (`client/`)
*   **No Changes Required.**
*   The user interaction (uploading a ZIP) remains identical. The complexity is hidden in the backend.

## Implementation Steps
1.  **Verify HDFS:** Ensure `hdfs` commands works in the Node.js environment.
2.  **Update `server/index.js`:**
    *   Import `execSync` to run HDFS shell commands.
    *   Add logic to upload extracted files to HDFS.
    *   Update the `spawn` arguments to point to the HDFS URIs.
    *   (Optional) Add logic to download the model back for local inference.

## Considerations
*   **Performance:** Uploading to HDFS adds latency to the start of the training process.
*   **Stability:** If HDFS is down, the application will fail. Error handling must check for HDFS availability.
