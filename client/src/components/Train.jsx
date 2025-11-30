import React, { useState, useCallback } from 'react';
import { useDropzone } from 'react-dropzone';
import axios from 'axios';
import { motion } from 'framer-motion';
import { clsx } from 'clsx';

export default function Train() {
  const [logs, setLogs] = useState("");
  const [status, setStatus] = useState('idle'); // idle, uploading, training, completed, error
  const [message, setMessage] = useState('');
  const [customName, setCustomName] = useState('');

  const onDrop = useCallback(async (acceptedFiles) => {
    const file = acceptedFiles[0];
    if (!file) return;

    setStatus('uploading');
    setLogs("Creating upload payload...\n");
    
    const formData = new FormData();
    formData.append('dataset', file);
    if (customName) {
        formData.append('customModelName', customName);
    }

    try {
      setLogs(prev => prev + "Uploading dataset (this might take a moment)...\n");
      
      const response = await axios.post('http://localhost:3001/api/train', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
        onUploadProgress: (progressEvent) => {
            const percentCompleted = Math.round((progressEvent.loaded * 100) / progressEvent.total);
            setLogs(prev => prev.split('\n').filter(l => !l.includes('Upload Progress')).join('\n') + `Upload Progress: ${percentCompleted}%\n`);
        }
      });

      setStatus('completed');
      setMessage(response.data.message + (response.data.modelName ? ` (Saved as: ${response.data.modelName})` : ""));
      setLogs(prev => prev + "\n" + (response.data.logs || "No Spark logs returned."));
      
    } catch (error) {
      setStatus('error');
      setMessage("Training Failed");
      setLogs(prev => prev + "\nError: " + (error.response?.data?.message || error.message));
      if (error.response?.data?.logs) {
          setLogs(prev => prev + "\n--- Spark Logs ---\n" + error.response.data.logs);
      }
    }
  }, [customName]);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: { 'application/zip': ['.zip'] },
    multiple: false
  });

  return (
    <motion.div 
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="max-w-2xl mx-auto p-6 bg-slate-800 rounded-xl shadow-2xl border border-slate-700"
    >
      <h2 className="text-2xl font-bold mb-4 text-blue-400">Train Model</h2>
      
      <div className="mb-6">
          <label className="block text-xs text-slate-400 mb-1 uppercase tracking-wide">Model Name (Optional)</label>
          <input 
            type="text" 
            placeholder="e.g., ChestXRay_v1"
            value={customName}
            onChange={(e) => setCustomName(e.target.value)}
            className="w-full bg-slate-900 border border-slate-600 text-white text-sm rounded-lg focus:ring-blue-500 focus:border-blue-500 block p-2.5"
          />
          <p className="text-xs text-slate-500 mt-1">If left blank, a timestamp will be used.</p>
      </div>

      <p className="text-gray-400 mb-4">Upload a .zip file containing <span className="font-mono text-yellow-300">/NORMAL</span> and <span className="font-mono text-yellow-300">/PNEUMONIA</span> folders.</p>

      <div 
        {...getRootProps()} 
        className={clsx(
          "border-2 border-dashed rounded-lg p-10 text-center cursor-pointer transition-colors",
          isDragActive ? "border-blue-500 bg-blue-500/10" : "border-slate-600 hover:border-blue-400 hover:bg-slate-700/50",
          status === 'uploading' && "opacity-50 pointer-events-none"
        )}
      >
        <input {...getInputProps()} />
        {status === 'idle' ? (
          <p className="text-lg text-gray-300">Drag & drop your dataset ZIP here, or click to select</p>
        ) : (
            <p className="text-lg text-blue-300 animate-pulse">Processing...</p>
        )}
      </div>

      {logs && (
        <div className="mt-6">
          <h3 className="text-sm font-semibold text-gray-500 mb-2 uppercase tracking-wider">Console Output</h3>
          <div className="bg-black/80 p-4 rounded-lg h-64 overflow-y-auto font-mono text-xs text-green-400 whitespace-pre-wrap shadow-inner">
            {logs}
          </div>
        </div>
      )}

      {status === 'completed' && (
        <div className="mt-4 p-4 bg-green-500/20 border border-green-500/50 rounded text-green-300 text-center">
          ✅ {message}
        </div>
      )}
    </motion.div>
  );
}