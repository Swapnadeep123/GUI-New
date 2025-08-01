document.addEventListener('DOMContentLoaded', () => {
    const datasetUpload = document.getElementById('dataset-upload');
    const datasetUploadStatus = document.getElementById('dataset-upload-status');
    const preprocessButton = document.getElementById('preprocess-button');
    const preprocessingOutputPanel = document.getElementById('preprocessing-output-panel');
    const featureExtractButton = document.getElementById('feature-extract-button');
    const imageUpload = document.getElementById('image-upload');
    const trainingLog = document.getElementById('training-log');
    const finalOutputPanel = document.getElementById('final-output-panel');

    const uploadSection = document.getElementById('upload-section');
    const preprocessingSection = document.getElementById('preprocessing-section');
    const featureExtractionSection = document.getElementById('feature-extraction-section');
    const liveOutputSection = document.getElementById('live-output-section');
    const finalOutputSection = document.getElementById('final-output-section');
    const predictionSection = document.getElementById('prediction-section');

    let colabUrl = '';
    let currentWebSocket = null;
    let selectedDatasetFile = null; // To store the file until preprocessing starts

    // --- UI State Management ---
    function setUIState(state) {
        // Hide all sections initially
        preprocessingSection.style.display = 'none';
        featureExtractionSection.style.display = 'none';
        liveOutputSection.style.display = 'none';
        finalOutputSection.style.display = 'none';
        predictionSection.style.display = 'none';

        // Enable/disable buttons
        preprocessButton.disabled = true;
        featureExtractButton.disabled = true;

        // Clear status message by default
        datasetUploadStatus.textContent = '';
        datasetUploadStatus.className = 'status-message';
        preprocessingOutputPanel.textContent = 'Preprocessing summary will appear here.';

        switch (state) {
            case 'initial':
                // Only upload section visible, buttons disabled
                trainingLog.textContent = 'Workflow logs will appear here...';
                finalOutputPanel.textContent = 'No final output yet.';
                break;
            case 'dataset_selected':
                // Dataset selected, now show preprocess button
                preprocessingSection.style.display = 'block';
                preprocessButton.disabled = false;
                datasetUploadStatus.textContent = `File selected: ${selectedDatasetFile.name}`;
                datasetUploadStatus.classList.add('success');
                break;
            case 'connecting_to_colab':
                preprocessingSection.style.display = 'block';
                liveOutputSection.style.display = 'block';
                preprocessButton.disabled = true; // Disable during connection/upload
                datasetUploadStatus.textContent = `Uploading ${selectedDatasetFile.name} to Colab...`;
                datasetUploadStatus.classList.remove('success');
                datasetUploadStatus.classList.add('info'); // Add a neutral info class if you want
                break;
            case 'preprocessing_in_progress':
                preprocessingSection.style.display = 'block';
                liveOutputSection.style.display = 'block';
                // Button disabled during preprocessing
                datasetUploadStatus.textContent = `Dataset uploaded. Preprocessing in progress...`;
                datasetUploadStatus.classList.add('success');
                break;
            case 'feature_extraction_ready':
                preprocessingSection.style.display = 'block';
                featureExtractionSection.style.display = 'block';
                liveOutputSection.style.display = 'block';
                featureExtractButton.disabled = false;
                datasetUploadStatus.textContent = `Preprocessing complete.`;
                datasetUploadStatus.classList.add('success');
                break;
            case 'feature_extraction_in_progress':
                preprocessingSection.style.display = 'block';
                featureExtractionSection.style.display = 'block';
                liveOutputSection.style.display = 'block';
                // Button disabled during feature extraction
                break;
            case 'workflow_complete':
                preprocessingSection.style.display = 'block';
                featureExtractionSection.style.display = 'block';
                liveOutputSection.style.display = 'block';
                finalOutputSection.style.display = 'block';
                predictionSection.style.display = 'block';
                datasetUploadStatus.textContent = `Workflow complete.`;
                datasetUploadStatus.classList.add('success');
                break;
        }
    }

    // --- WebSocket Connection for Live Logs ---
    function connectWebSocket(url) {
        if (currentWebSocket) {
            currentWebSocket.close();
        }
        const wsUrl = url.replace(/^http/, 'ws') + '/workflow_log';
        currentWebSocket = new WebSocket(wsUrl);

        currentWebSocket.onopen = () => {
            console.log('WebSocket connection established.');
            trainingLog.textContent = 'Connection established. Waiting for workflow step to start...\n';
        };

        currentWebSocket.onmessage = (event) => {
            trainingLog.textContent += event.data + '\n';
            trainingLog.scrollTop = trainingLog.scrollHeight; // Auto-scroll
        };

        currentWebSocket.onclose = () => {
            console.log('WebSocket connection closed.');
            trainingLog.textContent += '\n--- Workflow Step Finished ---';
        };

        currentWebSocket.onerror = (error) => {
            console.error('WebSocket Error:', error);
            trainingLog.textContent += '\n--- ERROR: Could not connect to workflow log ---';
        };
    }

    // --- Event Listeners ---

    // Initial state setup
    setUIState('initial');

    // Dataset Upload (just select, don't send yet)
    datasetUpload.addEventListener('change', () => {
        selectedDatasetFile = datasetUpload.files[0];
        if (selectedDatasetFile) {
            setUIState('dataset_selected');
        } else {
            setUIState('initial');
        }
    });

    // Start Preprocessing (now handles URL prompt and dataset upload)
    preprocessButton.addEventListener('click', () => {
        if (!selectedDatasetFile) {
            alert('Please select a dataset zip file first.');
            setUIState('initial');
            return;
        }

        colabUrl = prompt("Please enter your ngrok URL from Google Colab:");
        if (!colabUrl) {
            alert("Preprocessing cancelled. You must provide a Colab URL.");
            setUIState('dataset_selected'); // Go back to ready state
            return;
        }

        setUIState('connecting_to_colab');
        connectWebSocket(colabUrl);
        trainingLog.textContent += '\n--- Uploading Dataset to Colab ---';

        const formData = new FormData();
        formData.append('dataset', selectedDatasetFile);

        fetch(colabUrl + '/upload_dataset', {
            method: 'POST',
            body: formData
        })
        .then(response => response.json())
        .then(data => {
            if(data.error) {
                trainingLog.textContent += `\nERROR: ${data.error}`;
                datasetUploadStatus.textContent = `Upload failed: ${data.error}`;
                datasetUploadStatus.classList.remove('success', 'info');
                datasetUploadStatus.classList.add('error');
                setUIState('dataset_selected'); // Allow retry
            } else {
                trainingLog.textContent += `\nSUCCESS: ${data.message}`;
                // Now that dataset is uploaded, start preprocessing
                setUIState('preprocessing_in_progress');
                trainingLog.textContent += '\n--- Starting Preprocessing ---';

                return fetch(colabUrl + '/preprocess', {
                    method: 'POST',
                });
            }
        })
        .then(response => response.json())
        .then(data => {
            if(data.error) {
                trainingLog.textContent += `\nERROR: ${data.error}`;
                preprocessingOutputPanel.textContent = `Preprocessing failed: ${data.error}`;
                preprocessingOutputPanel.classList.add('error');
                setUIState('preprocessing_ready'); // Allow retry
            } else {
                trainingLog.textContent += `\nSUCCESS: ${data.message}`;
                preprocessingOutputPanel.textContent = data.preprocessing_summary || 'Preprocessing completed successfully.';
                preprocessingOutputPanel.classList.add('success');
                setUIState('feature_extraction_ready');
            }
        })
        .catch(error => {
            console.error('Error during dataset upload or preprocessing:', error);
            trainingLog.textContent += `\n--- FATAL ERROR: Could not complete preprocessing step. Check console. ---`;
            datasetUploadStatus.textContent = `Fatal error during upload/preprocessing.`;
            datasetUploadStatus.classList.remove('success', 'info');
            datasetUploadStatus.classList.add('error');
            setUIState('dataset_selected'); // Allow retry
        });
    });

    // Start Feature Extraction & Training
    featureExtractButton.addEventListener('click', () => {
        setUIState('feature_extraction_in_progress');
        trainingLog.textContent += '\n--- Starting Feature Extraction and Model Training ---';

        fetch(colabUrl + '/feature_extract_and_train', {
            method: 'POST',
        })
        .then(response => response.json())
        .then(data => {
            if(data.error) {
                trainingLog.textContent += `\nERROR: ${data.error}`;
                setUIState('feature_extraction_ready'); // Allow retry
            } else {
                trainingLog.textContent += `\nSUCCESS: ${data.message}`;
                finalOutputPanel.textContent = data.final_output || 'Training and feature extraction complete.';
                setUIState('workflow_complete');
            }
        })
        .catch(error => {
            console.error('Error during feature extraction/training:', error);
            trainingLog.textContent += `\n--- FATAL ERROR: Could not start feature extraction/training. Check console. ---`;
            setUIState('feature_extraction_ready'); // Allow retry
        });
    });

    // Single image prediction
    imageUpload.addEventListener('change', function(event) {
        const file = event.target.files[0];
        if (file) {
            const reader = new FileReader();
            reader.onload = function(e) {
                const imageOutput = document.getElementById('image-output');
                imageOutput.innerHTML = `<img src="${e.target.result}" alt="Uploaded Image">`;
                
                const formData = new FormData();
                formData.append('image', file);

                fetch(colabUrl + '/predict', {
                    method: 'POST',
                    body: formData
                })
                .then(response => response.json())
                .then(data => {
                    document.getElementById('accuracy-output').innerText = data.accuracy;
                    document.getElementById('image-output').innerHTML = `<h2>${data.prediction}</h2>`;
                })
                .catch(error => {
                    console.error('Error:', error);
                    alert('Error communicating with the Colab server for prediction.');
                });
            };
            reader.readAsDataURL(file);
        }
    });
});