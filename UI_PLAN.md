# UI Development Plan: Pneumonia Detection App

## Overview
This document outlines the plan to transform the existing CLI-based Spark application into a modern, user-friendly web application. The goal is to provide a visual interface for training the model and performing single-image predictions.

## 🚀 Tech Stack

*   **Frontend:** React (Vite) + Tailwind CSS + Framer Motion
    *   *Purpose:* Responsive, aesthetic UI with smooth animations.
*   **Backend:** Node.js + Express
    *   *Purpose:* Middleware to handle file uploads and execute the local Java Spark commands.
*   **Core Engine:** Apache Spark (Java)
    *   *Purpose:* Existing logic for image processing and machine learning (refactored).

## 🏗️ Architecture

1.  **User Interaction:** User interacts with the React UI to either upload a dataset for training or a single image for prediction.
2.  **API Layer:** The React app sends HTTP requests (files/commands) to the Node.js Express server.
3.  **Execution:**
    *   **Training:** Node.js receives a dataset, saves it, and spawns a child process running `java ImageProcessor train <path>`.
    *   **Prediction:** Node.js receives an image, saves it, and spawns a child process running `java ImageProcessor predict <path>`.
4.  **Response:** The Java application prints results to `stdout`. Node.js parses this output and returns a JSON response to the frontend.

## 📅 Development Phases

### Phase 1: Java Core Refactoring
The current `ImageProcessor.java` runs a monolithic "Load -> Train -> Test -> Save" pipeline. It needs to be modularized to support CLI arguments for distinct modes.

*   **Objective:** Modify `main` method to switch behavior based on `args[0]`.
*   **Mode A (`train`):** Accepts directory path. Loads data, trains model, evaluates, and saves the model to a fixed location.
*   **Mode B (`predict`):** Accepts single image path. Loads the saved model, processes the image, and prints the classification result.
*   **Output Standardization:** Ensure Java prints a parseable result string (e.g., `PREDICTION: NORMAL`) for the Node.js server to read.

### Phase 2: Backend Implementation (Node.js)
*   **Setup:** Initialize a simple Express server.
*   **Endpoints:**
    *   `POST /api/train`: Handles dataset uploads (zip) and triggers the Spark training job.
    *   `POST /api/predict`: Handles single image upload and triggers the Spark prediction job.
*   **Process Management:** Use `child_process.spawn` to run Java and stream stdout/stderr back to the client (optional) or return the final result.

### Phase 3: Frontend Implementation (React)
*   **Setup:** Vite project with Tailwind CSS.
*   **Home Screen:** Two main cards/sections: "Train New Model" vs. "Run Diagnosis".
*   **Training UI:**
    *   File Dropzone for bulk images.
    *   Real-time log viewer (simulating a terminal) to show Spark progress.
*   **Prediction UI:**
    *   Single image dropzone.
    *   "Scanning" animation state.
    *   Result display (Green for Normal, Red for Pneumonia).

## Future Enhancements
*   Dockerize the entire application for easier deployment.
*   Add a history view to see past predictions.
