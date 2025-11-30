import React, { useState, useCallback, useEffect } from 'react';
import { useDropzone } from 'react-dropzone';
import axios from 'axios';
import { motion, AnimatePresence } from 'framer-motion';
import { clsx } from 'clsx';

export default function Predict() {
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  
  // Model Selection State
  const [models, setModels] = useState([]);
  const [selectedModel, setSelectedModel] = useState("");
  const [fetchingModels, setFetchingModels] = useState(true);

  // Fetch models on mount
  useEffect(() => {
    axios.get('http://localhost:3001/api/models')
      .then(res => {
        if (res.data.success && res.data.models.length > 0) {
          setModels(res.data.models);
          setSelectedModel(res.data.models[0]); // Default to newest
        }
      })
      .catch(err => console.error("Failed to fetch models", err))
      .finally(() => setFetchingModels(false));
  }, []);

  const onDrop = useCallback(async (acceptedFiles) => {
    const selectedFile = acceptedFiles[0];
    if (!selectedFile) return;
    
    if (!selectedModel) {
        setError("No model selected. Please train a model first.");
        return;
    }

    setFile(selectedFile);
    setPreview(URL.createObjectURL(selectedFile));
    setResult(null);
    setError(null);
    setLoading(true);

    const formData = new FormData();
    formData.append('image', selectedFile);
    formData.append('modelName', selectedModel);

    try {
      const response = await axios.post('http://localhost:3001/api/predict', formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });

      setResult(response.data); 
    } catch (err) {
      setError(err.response?.data?.message || "Analysis failed.");
    } finally {
      setLoading(false);
    }
  }, [selectedModel]);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({ 
    onDrop, 
    accept: { 'image/*': ['.jpeg', '.jpg', '.png'] },
    multiple: false,
    disabled: !selectedModel // Disable drop if no model
  });

  return (
    <motion.div 
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="max-w-md mx-auto"
    >
      <div className="bg-slate-800 rounded-xl shadow-2xl border border-slate-700 overflow-hidden">
        <div className="p-6 border-b border-slate-700">
          <h2 className="text-2xl font-bold text-purple-400 text-center">X-Ray Analysis</h2>
          
          {/* Model Selector */}
          <div className="mt-4">
            <label className="block text-xs text-slate-400 mb-1 uppercase tracking-wide">Select Model</label>
            {fetchingModels ? (
                <div className="h-10 bg-slate-700/50 rounded animate-pulse"></div>
            ) : models.length > 0 ? (
                <select 
                    value={selectedModel}
                    onChange={(e) => setSelectedModel(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-600 text-white text-sm rounded-lg focus:ring-purple-500 focus:border-purple-500 block p-2.5"
                >
                    {models.map(m => (
                        <option key={m} value={m}>{m}</option>
                    ))}
                </select>
            ) : (
                <div className="text-red-400 text-sm bg-red-900/20 p-2 rounded border border-red-500/50">
                    No trained models found. Please go to the "Train" tab.
                </div>
            )}
          </div>
        </div>

        <div className="p-6">
           {/* Dropzone / Preview Area */}
           <div 
            {...getRootProps()} 
            className={clsx(
              "relative aspect-square rounded-lg overflow-hidden border-2 border-dashed transition-all flex items-center justify-center bg-slate-900/50",
              isDragActive ? "border-purple-500 bg-purple-500/10" : "border-slate-600 hover:border-purple-400",
              preview ? "border-transparent" : "p-8",
              !selectedModel && "opacity-50 cursor-not-allowed"
            )}
          >
            <input {...getInputProps()} />
            
            {preview ? (
              <img src={preview} alt="X-Ray" className="w-full h-full object-cover opacity-80" />
            ) : (
              <div className="text-center text-gray-400">
                <svg className="w-12 h-12 mx-auto mb-3 text-slate-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"></path></svg>
                <p className="text-sm">
                    {selectedModel ? "Drop image here" : "Select a model above"}
                </p>
              </div>
            )}

            {/* Loading Overlay */}
            {loading && (
               <div className="absolute inset-0 bg-black/60 flex flex-col items-center justify-center backdrop-blur-sm">
                  <div className="w-12 h-12 border-4 border-purple-500 border-t-transparent rounded-full animate-spin mb-3"></div>
                  <span className="text-purple-300 font-mono text-sm animate-pulse">SCANNING...</span>
               </div>
            )}
          </div>
        </div>

        {/* Results Area */}
        <AnimatePresence>
          {result && (
            <motion.div 
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className={clsx(
                "p-6 text-center border-t-4",
                result.result === 'PNEUMONIA' ? "bg-red-900/20 border-red-500" : "bg-green-900/20 border-green-500"
              )}
            >
              <p className="text-sm text-gray-400 uppercase tracking-widest mb-1">Diagnosis</p>
              <h3 className={clsx(
                "text-3xl font-black tracking-tight mb-2",
                 result.result === 'PNEUMONIA' ? "text-red-400" : "text-green-400"
              )}>
                {result.result}
              </h3>
              <div className="flex justify-center gap-2 mt-2">
                <div className="inline-flex items-center px-3 py-1 rounded-full bg-slate-900/50 border border-slate-700">
                    <span className="text-xs text-slate-400 mr-2">CONFIDENCE</span>
                    <span className="text-sm font-mono font-bold text-white">{(result.confidence * 100).toFixed(1)}%</span>
                </div>
                <div className="inline-flex items-center px-3 py-1 rounded-full bg-slate-900/50 border border-slate-700">
                    <span className="text-xs text-slate-400 mr-2">MODEL</span>
                    <span className="text-xs font-mono text-gray-300">{result.usedModel}</span>
                </div>
              </div>

              {result.processedImage && (
                  <div className="mt-6 pt-6 border-t border-slate-700">
                      <p className="text-xs text-slate-500 uppercase tracking-widest mb-4">Preprocessing Visualization</p>
                      <div className="flex items-center justify-center gap-8">
                          {/* Original */}
                          <div className="flex flex-col items-center group">
                              <div className="p-1 bg-slate-700/30 rounded-lg mb-2 transition-colors group-hover:bg-slate-600/50">
                                  <img 
                                      src={preview} 
                                      alt="Original Input" 
                                      className="w-32 h-32 object-cover rounded-md opacity-80 group-hover:opacity-100 transition-opacity"
                                  />
                              </div>
                              <span className="text-[10px] text-slate-400 font-mono">Original</span>
                          </div>

                          {/* Arrow */}
                          <div className="text-slate-600">
                              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17 8l4 4m0 0l-4 4m4-4H3"></path></svg>
                          </div>

                          {/* Processed */}
                          <div className="flex flex-col items-center group">
                              <div className="p-1 bg-white/10 rounded-lg mb-2">
                                  <img 
                                      src={`data:image/png;base64,${result.processedImage}`} 
                                      alt="Processed Input" 
                                      className="w-32 h-32 image-pixelated rounded-sm"
                                      style={{ imageRendering: 'pixelated' }}
                                  />
                              </div>
                              <span className="text-[10px] text-slate-400 font-mono">128x128 Grayscale</span>
                          </div>
                      </div>
                  </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {error && (
           <div className="p-4 bg-red-500/10 border-t border-red-500 text-center text-red-400 text-sm">
             ⚠️ {error}
           </div>
        )}
      </div>
    </motion.div>
  );
}