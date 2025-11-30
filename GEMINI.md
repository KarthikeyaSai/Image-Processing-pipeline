# Gemini Context: BigData-ImageProcessing

## Project Overview

This is a Java-based project that uses Apache Spark to build and train a machine learning model for image classification. Specifically, it classifies chest X-ray images as either "NORMAL" or "PNEUMONIA".

The core logic is implemented in `src/main/java/ImageProcessor.java` and follows these steps:
1.  **Initializes a SparkSession** for local execution.
2.  **Loads image data** from a specified path (defaults to HDFS) using Spark's `binaryFile` format.
3.  **Extracts labels** ("NORMAL" or "PNEUMONIA") from the image file paths using a regular expression.
4.  **Preprocesses images** using a User-Defined Function (UDF). This UDF resizes each image to 128x128 grayscale and flattens the pixel data into a feature vector. The `imgscalr-lib` library is used for resizing.
5.  **Trains a Logistic Regression model** using Spark MLlib on the preprocessed feature vectors.
6.  **Evaluates the model's accuracy** against a test dataset.
7.  **Saves the trained model** to disk (defaults to HDFS).

The project is built with Maven, and its dependencies are defined in `pom.xml`. The primary dependencies are `spark-core`, `spark-sql`, and `spark-mllib` from Apache Spark version 3.5.0.

## Building and Running

### Prerequisites

*   Java 8+
*   Maven

### Build

To compile the project and package it into a JAR file, run the following command from the project root:

```bash
mvn clean package -DskipTests
```

### Run

To execute the image processing and model training pipeline, use the following command. This command includes necessary JVM flags for running Spark on newer Java versions.

```bash
java \
  --add-opens=java.base/sun.nio.ch=ALL-UNNAMED \
  --add-opens=java.base/java.io=ALL-UNNAMED \
  -cp "target/spark-project-1.0.jar:$(mvn -q dependency:build-classpath -Dmdep.outputFile=/dev/stdout 2>/dev/null)" \
  ImageProcessor
```

**Note:** The application expects input images to be located in a directory structure like `/path/to/images/NORMAL/` and `/path/to/images/PNEUMONIA/`. The default input path is `hdfs://localhost:9000/images/test`, which you may need to edit in `ImageProcessor.java` to point to a local filesystem path if you are not using HDFS.

## Development Conventions

*   **Project Structure:** The project follows a standard Maven directory layout.
*   **Configuration:** Key parameters such as file paths, model hyperparameters, and image dimensions are currently hardcoded in the `main` method of the `ImageProcessor` class. For more advanced use, these could be externalized into a configuration file.
*   **Image Processing:** All image manipulation logic is encapsulated within the `ImageToVectorUDF` private static class, which keeps the main pipeline logic clean and focused on the data flow.
*   **Dependencies:** All project dependencies are managed through the `pom.xml` file.
