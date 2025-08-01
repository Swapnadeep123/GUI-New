import os
import zipfile
import threading
import time
import sys
from flask import Flask, request, jsonify
from flask_sockets import Sockets
from flask_cors import CORS
import tensorflow as tf
from tensorflow.keras.preprocessing.image import ImageDataGenerator
from tensorflow.keras.models import Sequential
from tensorflow.keras.layers import Conv2D, MaxPooling2D, Flatten, Dense, Dropout
from PIL import Image
import numpy as np
import io

# --- Basic Setup ---
app = Flask(__name__)
CORS(app)
sockets = Sockets(app)

# Global variables to hold the trained model and class indices
model = None
class_indices = None
dataset_base_path = '/content/dataset' # Where the unzipped dataset will live

# --- Real-time Logging Class ---
class WorkflowLogger:
    def __init__(self, websocket):
        self.ws = websocket

    def write(self, message):
        if not self.ws.closed:
            try:
                self.ws.send(message.strip())
                time.sleep(0.05) # Small delay to prevent overwhelming the connection
            except Exception as e:
                print(f"Error sending to WebSocket: {e}")
                # If there's an error, the socket might be closed, so we stop trying
                self.ws.close()

    def flush(self):
        pass

# --- WebSocket Route for Logging ---
@sockets.route('/workflow_log')
def workflow_log_socket(ws):
    # This function is called when the GUI connects to the WebSocket
    # We just keep it open to send logs to.
    while not ws.closed:
        time.sleep(1)

# --- Helper to get the active WebSocket client ---
def get_logger():
    # This is a simplified way to get the active WebSocket.
    # In a production system, you'd manage connections more robustly.
    for client_ws in sockets.server.clients.values():
        return WorkflowLogger(client_ws.ws)
    return None # No client connected

# --- Workflow Step 1: Upload Dataset ---
@app.route('/upload_dataset', methods=['POST'])
def upload_dataset():
    logger = get_logger()
    if not logger: return jsonify({'error': 'No WebSocket client connected.'}), 500

    if 'dataset' not in request.files:
        logger.write("Error: No dataset zip file found.")
        return jsonify({'error': 'No dataset zip file found'}), 400

    file = request.files['dataset']
    zip_path = '/content/uploaded_dataset.zip'
    file.save(zip_path)

    logger.write("Dataset zip received. Unzipping...")
    try:
        # Clean up previous dataset if it exists
        if os.path.exists(dataset_base_path):
            os.system(f'rm -rf {dataset_base_path}')
        os.makedirs(dataset_base_path, exist_ok=True)

        with zipfile.ZipFile(zip_path, 'r') as zip_ref:
            zip_ref.extractall(dataset_base_path)
        logger.write(f"Dataset unzipped to {dataset_base_path}")
        return jsonify({'message': 'Dataset uploaded and unzipped successfully.'})
    except Exception as e:
        logger.write(f"Error unzipping dataset: {e}")
        return jsonify({'error': f'Error unzipping dataset: {e}'}), 500

# --- Workflow Step 2: Preprocessing ---
@app.route('/preprocess', methods=['POST'])
def preprocess_route():
    logger = get_logger()
    if not logger: return jsonify({'error': 'No WebSocket client connected.'}), 500

    if not os.path.exists(dataset_base_path) or not os.listdir(dataset_base_path):
        logger.write("Error: Dataset not found. Please upload first.")
        return jsonify({'error': 'Dataset not found. Please upload first.'}), 400

    logger.write("Starting dataset preprocessing...")
    try:
        # --- YOUR PREPROCESSING LOGIC GOES HERE ---
        # This is a placeholder. Replace with your actual image preprocessing.
        # Example: resizing, converting to grayscale, cleaning, etc.
        # You might iterate through files in dataset_base_path and save processed
        # images to a new directory, e.g., /content/preprocessed_dataset
        
        # Simulate some work and generate a dummy summary
        time.sleep(3) 
        processed_files_count = 123 # Replace with actual count
        summary = f"Successfully preprocessed {processed_files_count} images. Ready for feature extraction."
        logger.write("Preprocessing complete.")
        # --- END OF YOUR PREPROCESSING LOGIC ---

        return jsonify({'message': 'Preprocessing finished successfully.', 'preprocessing_summary': summary})
    except Exception as e:
        logger.write(f"Error during preprocessing: {e}")
        return jsonify({'error': f'Preprocessing failed: {e}'}), 500

# --- Workflow Step 3: Feature Extraction & Training ---
@app.route('/feature_extract_and_train', methods=['POST'])
def feature_extract_and_train_route():
    global model, class_indices
    logger = get_logger()
    if not logger: return jsonify({'error': 'No WebSocket client connected.'}), 500

    # Assuming preprocessing created a ready dataset, or we use the base one
    processed_dataset_path = dataset_base_path # Or /content/preprocessed_dataset if you made one

    if not os.path.exists(processed_dataset_path) or not os.listdir(processed_dataset_path):
        logger.write("Error: Processed dataset not found. Please preprocess first.")
        return jsonify({'error': 'Processed dataset not found. Please preprocess first.'}), 400

    logger.write("Starting feature extraction and model training...")
    try:
        # --- YOUR FEATURE EXTRACTION AND TRAINING LOGIC GOES HERE ---
        # This is a placeholder. Replace with your actual model training.
        # Use the processed_dataset_path for ImageDataGenerator

        image_size = (128, 128)
        batch_size = 32

        datagen = ImageDataGenerator(rescale=1./255, validation_split=0.2)

        train_generator = datagen.flow_from_directory(
            processed_dataset_path,
            target_size=image_size,
            batch_size=batch_size,
            class_mode='categorical',
            subset='training')

        validation_generator = datagen.flow_from_directory(
            processed_dataset_path,
            target_size=image_size,
            batch_size=batch_size,
            class_mode='categorical',
            subset='validation')
        
        class_indices = train_generator.class_indices

        temp_model = Sequential([
            Conv2D(32, (3, 3), activation='relu', input_shape=(image_size[0], image_size[1], 3)),
            MaxPooling2D(2, 2),
            Conv2D(64, (3, 3), activation='relu'),
            MaxPooling2D(2, 2),
            Flatten(),
            Dense(128, activation='relu'),
            Dense(train_generator.num_classes, activation='softmax')
        ])

        temp_model.compile(optimizer='adam', loss='categorical_crossentropy', metrics=['accuracy'])

        # Redirect Keras output to our logger
        original_stdout = sys.stdout
        sys.stdout = logger

        temp_model.fit(
            train_generator,
            steps_per_epoch=train_generator.samples // batch_size,
            validation_data=validation_generator,
            validation_steps=validation_generator.samples // batch_size,
            epochs=10 # You can adjust this
        )
        sys.stdout = original_stdout # Restore stdout

        logger.write("Model training complete.")
        model = temp_model # Assign trained model globally

        final_output_message = f"Training completed successfully! Model accuracy: {temp_model.evaluate(validation_generator, verbose=0)[1]:.2f}"
        logger.write(final_output_message)
        # --- END OF YOUR FEATURE EXTRACTION AND TRAINING LOGIC ---

        return jsonify({'message': 'Feature extraction and training finished.', 'final_output': final_output_message})
    except Exception as e:
        logger.write(f"Error during feature extraction/training: {e}")
        return jsonify({'error': f'Feature extraction/training failed: {e}'}), 500

# --- Prediction Route ---
@app.route('/predict', methods=['POST'])
def predict():
    global model, class_indices
    if model is None:
        return jsonify({'error': 'Model not trained yet. Please complete the workflow.'}), 400

    if 'image' not in request.files:
        return jsonify({'error': 'No image found'}), 400

    file = request.files['image']
    img = Image.open(file.stream).convert('RGB') # Ensure 3 channels
    img = img.resize((128, 128)) # Must match training image_size
    img_array = np.array(img) / 255.0
    img_array = np.expand_dims(img_array, axis=0)

    prediction = model.predict(img_array)[0]
    pred_index = np.argmax(prediction)
    
    # Convert index to class name
    if class_indices:
        inv_class_indices = {v: k for k, v in class_indices.items()}
        predicted_class = inv_class_indices.get(pred_index, f"Unknown ({pred_index})")
    else:
        predicted_class = f"Class {pred_index}" # Fallback if class_indices not set

    accuracy = float(prediction[pred_index])

    return jsonify({
        'prediction': predicted_class,
        'accuracy': f'{accuracy:.2%}'
    })

if __name__ == '__main__':
    # In Colab, you would run this with ngrok
    # from flask_ngrok import run_with_ngrok
    # run_with_ngrok(app)
    # app.run()
    # For local testing:
    from gevent import pywsgi
    from geventwebsocket.handler import WebSocketHandler
    server = pywsgi.WSGIServer(('', 5000), app, handler_class=WebSocketHandler)
    print("Server listening on port 5000")
    server.serve_forever()