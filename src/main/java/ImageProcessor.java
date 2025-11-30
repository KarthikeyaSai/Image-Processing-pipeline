import org.apache.spark.sql.SparkSession;
import static org.apache.spark.sql.functions.*;
import org.apache.spark.ml.feature.StringIndexer;
import org.apache.spark.sql.Dataset;
import org.apache.spark.sql.Row;
import org.apache.spark.sql.api.java.UDF1;
import org.apache.spark.ml.linalg.Vector;
import org.apache.spark.ml.linalg.Vectors;
import org.apache.spark.ml.linalg.VectorUDT;
import org.apache.spark.ml.classification.LogisticRegression;
import org.apache.spark.ml.classification.LogisticRegressionModel;
import org.apache.spark.ml.evaluation.MulticlassClassificationEvaluator;
import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.awt.Image;
import java.awt.Color;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.util.Arrays;
import java.util.Base64;

public class ImageProcessor {

    public static void main(String[] args) throws IOException {
        // Usage:
        // Mode 1 (Train):   java ImageProcessor train <images_dir> <model_save_dir>
        // Mode 2 (Predict): java ImageProcessor predict <model_dir> <image_path>
        
        if (args.length < 3) {
            System.err.println("Usage:");
            System.err.println("  Train:   java ImageProcessor train <images_dir> <model_save_dir>");
            System.err.println("  Predict: java ImageProcessor predict <model_dir> <image_path>");
            System.exit(1);
        }

        String mode = args[0];

        SparkSession spark = SparkSession
            .builder()
            .appName("PneumoniaImageProcessing")
            .master("local[*]")
            .getOrCreate();

        spark.udf().register(
            "preprocessUDF",
            new ImageToVectorUDF(),
            new VectorUDT()
        );

        try {
            if (mode.equalsIgnoreCase("train")) {
                String imagesPath = args[1];
                String modelPath = args[2];
                train(spark, imagesPath, modelPath);
            } else if (mode.equalsIgnoreCase("predict")) {
                String modelPath = args[1];
                String imagePath = args[2];
                predict(spark, modelPath, imagePath);
            } else {
                System.err.println("Invalid mode: " + mode);
                System.exit(1);
            }
        } finally {
            spark.stop();
        }
    }

    private static void train(SparkSession spark, String imagesPath, String modelSavePath) throws IOException {
        System.out.println("Starting Training Mode...");
        System.out.println("Images Path: " + imagesPath);
        System.out.println("Model Output: " + modelSavePath);

        // 1. Load Images
        // Support both local file:// and hdfs:// or implicit local paths
        Dataset<Row> rawImagesDF = spark.read()
            .format("binaryFile")
            .option("pathGlobFilter", "*.jpeg")
            .option("recursiveFileLookup", true)
            .load(imagesPath);

        // 2. Extract Labels (Folder Name)
        Dataset<Row> labeledDF = rawImagesDF
            .withColumn("labelString", 
            regexp_extract(col("path"), ".*/(NORMAL|PNEUMONIA)/.*", 1)
        );
        // Filter out images where label couldn't be extracted (just in case)
        labeledDF = labeledDF.filter(length(col("labelString")).gt(0));

        // 3. Index Labels (Alphabetical: NORMAL=0.0, PNEUMONIA=1.0)
        StringIndexer labelIndexer = new StringIndexer()
            .setInputCol("labelString")
            .setOutputCol("label")
            .setStringOrderType("alphabetAsc");

        Dataset<Row> indexedDF = labelIndexer
            .fit(labeledDF)
            .transform(labeledDF);

        // 4. Preprocess Images (Vectorization)
        Dataset<Row> preprocessedDF = indexedDF.withColumn(
            "features",
            callUDF("preprocessUDF", col("content"))
        );

        Dataset<Row> finalMLData = preprocessedDF.select("label", "features");

        // 5. Train/Test Split
        Dataset<Row>[] splits = finalMLData.randomSplit(new double[] {0.7, 0.3}, 12345);
        Dataset<Row> trainingData = splits[0];
        Dataset<Row> testData = splits[1];

        System.out.println("Training data count: " + trainingData.count());
        System.out.println("Test data count: " + testData.count());

        // 6. Train Model
        LogisticRegression lr = new LogisticRegression()
            .setMaxIter(10)
            .setRegParam(0.01)
            .setFeaturesCol("features")
            .setLabelCol("label");

        LogisticRegressionModel model = lr.fit(trainingData);
        System.out.println("Model trained successfully!");

        // 7. Evaluate
        Dataset<Row> predictions = model.transform(testData);
        MulticlassClassificationEvaluator evaluator = new MulticlassClassificationEvaluator()
            .setLabelCol("label")
            .setPredictionCol("prediction")
            .setMetricName("accuracy");

        double accuracy = evaluator.evaluate(predictions);
        System.out.printf("Model Accuracy on Test Data: %.4f%n", accuracy);

        // 8. Save Model
        // Overwrite if exists
        model.write().overwrite().save(modelSavePath);
        System.out.println("Model saved to: " + modelSavePath);
    }

    private static void predict(SparkSession spark, String modelPath, String imagePath) throws IOException {
        // 1. Load Model
        LogisticRegressionModel model = LogisticRegressionModel.load(modelPath);

        // 2. Load Single Image
        Dataset<Row> rawImageDF = spark.read()
            .format("binaryFile")
            .load(imagePath);

        // 3. Preprocess (For Model)
        Dataset<Row> featuresDF = rawImageDF.withColumn(
            "features", 
            callUDF("preprocessUDF", col("content"))
        );

        // 4. Predict
        Dataset<Row> result = model.transform(featuresDF);
        
        // 5. Output Result
        Row predictionRow = result.select("prediction", "probability").head();
        double prediction = predictionRow.getDouble(0);
        Vector probability = predictionRow.getAs(1);

        String label = (prediction == 0.0) ? "NORMAL" : "PNEUMONIA";
        
        // --- Visualization Logic: Generate Base64 of Preprocessed Image ---
        // We replicate the UDF logic here to show the user exactly what the model sees
        File imgFile = new File(imagePath.replace("file:", "")); // Handle potential URI prefix
        BufferedImage originalImage = ImageIO.read(imgFile);
        
        if (originalImage != null) {
            int TARGET_WIDTH = 128;
            int TARGET_HEIGHT = 128;
            
            BufferedImage resizedImage = new BufferedImage(
                    TARGET_WIDTH, TARGET_HEIGHT, BufferedImage.TYPE_BYTE_GRAY);
            
            resizedImage.getGraphics().drawImage(
                    originalImage.getScaledInstance(TARGET_WIDTH, TARGET_HEIGHT, Image.SCALE_SMOOTH),
                    0, 0, null);
            
            ByteArrayOutputStream baos = new ByteArrayOutputStream();
            ImageIO.write(resizedImage, "png", baos);
            String base64Image = Base64.getEncoder().encodeToString(baos.toByteArray());
            
            System.out.println("PROCESSED_IMAGE: " + base64Image);
        }

        System.out.println("--------------------------------------------------");
        System.out.println("RESULT: " + label);
        System.out.println("CONFIDENCE: " + probability.apply((int)prediction)); 
        System.out.println("--------------------------------------------------");
    }

    // --- UDF Class (Unchanged Logic) ---
    private static class ImageToVectorUDF implements UDF1<byte[], Vector> {

        private static final int TARGET_WIDTH = 128;
        private static final int TARGET_HEIGHT = 128;

        @Override
        public Vector call(byte[] imageBytes) throws IOException {
            
            ByteArrayInputStream bais = new ByteArrayInputStream(imageBytes);
            BufferedImage originalImage = ImageIO.read(bais);
            bais.close();

            if (originalImage == null) {
                return Vectors.dense(new double[TARGET_WIDTH * TARGET_HEIGHT]);
            }

            BufferedImage resizedImage = new BufferedImage(
                    TARGET_WIDTH, TARGET_HEIGHT, BufferedImage.TYPE_BYTE_GRAY);
            
            resizedImage.getGraphics().drawImage(
                    originalImage.getScaledInstance(TARGET_WIDTH, TARGET_HEIGHT, Image.SCALE_SMOOTH),
                    0, 0, null);

            double[] pixels = new double[TARGET_WIDTH * TARGET_HEIGHT];
            int i = 0;
            for (int y = 0; y < TARGET_HEIGHT; y++) {
                for (int x = 0; x < TARGET_WIDTH; x++) {
                    int gray = new Color(resizedImage.getRGB(x, y)).getRed();
                    pixels[i] = gray / 255.0;
                    i++;
                }
            }
            return Vectors.dense(pixels);
        }
    }
}