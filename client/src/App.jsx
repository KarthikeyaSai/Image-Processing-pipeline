import React, { useState } from 'react';
import { clsx } from 'clsx';
import Train from './components/Train';
import Predict from './components/Predict';

function App() {
  const [mode, setMode] = useState('predict'); // 'train' | 'predict'

  return (
    <div className="min-h-screen bg-slate-900 flex flex-col items-center py-12 px-4">
      <header className="mb-10 text-center">
        <h1 className="text-4xl font-extrabold text-transparent bg-clip-text bg-gradient-to-r from-blue-400 to-purple-500 mb-2">
          Pneumonia Detector
        </h1>
        <p className="text-slate-500">Powered by Apache Spark & MLlib</p>
      </header>

      {/* Navigation Toggle */}
      <div className="bg-slate-800 p-1 rounded-lg flex mb-10 shadow-lg border border-slate-700">
        <button
          onClick={() => setMode('predict')}
          className={clsx(
            "px-6 py-2 rounded-md text-sm font-medium transition-all duration-200",
            mode === 'predict' ? "bg-slate-700 text-purple-300 shadow" : "text-slate-400 hover:text-white"
          )}
        >
          Analyze Image
        </button>
        <button
          onClick={() => setMode('train')}
          className={clsx(
            "px-6 py-2 rounded-md text-sm font-medium transition-all duration-200",
            mode === 'train' ? "bg-slate-700 text-blue-300 shadow" : "text-slate-400 hover:text-white"
          )}
        >
          Train Model
        </button>
      </div>

      {/* Content Area */}
      <div className="w-full max-w-4xl">
        {mode === 'train' ? <Train /> : <Predict />}
      </div>

      <footer className="mt-auto pt-10 text-slate-600 text-xs">
        BigData Image Processing Project
      </footer>
    </div>
  );
}

export default App;