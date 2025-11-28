// Utility to check file validity
export const validateFile = (file: File): string | null => {
    // Check extension first as it's more reliable than file.type for some formats
    const validExtensions = ['mp3', 'wav', 'm4a', 'mp4', 'mov', 'mpeg', 'mpg', 'ogg', 'aac', 'flac', 'webm'];
    const ext = file.name.split('.').pop()?.toLowerCase();
    
    if (!ext || !validExtensions.includes(ext)) {
         // Double check MIME if extension check failed (rare edge cases)
         const validMimes = ['audio/', 'video/'];
         if (!validMimes.some(mime => file.type.startsWith(mime))) {
             return "不支援的檔案格式。請上傳 MP3, WAV, M4A, MP4 或 MOV。";
         }
    }
    return null;
};

// Helper to get correct MIME type for Gemini
export const getGeminiMimeType = (file: File): string => {
    const ext = file.name.split('.').pop()?.toLowerCase();
    
    // Explicit mapping for common formats to ensure API compatibility
    if (ext === 'm4a') return 'audio/mp4';
    if (ext === 'wav') return 'audio/wav';
    if (ext === 'mp3') return 'audio/mp3';
    if (ext === 'mp4') return 'video/mp4';
    if (ext === 'mov') return 'video/quicktime';
    if (ext === 'mpeg' || ext === 'mpg') return 'audio/mpeg';
    if (ext === 'webm') return 'audio/webm';
    
    return file.type || 'audio/mp3'; // Fallback
};

// Convert Video/Audio to MP3 (Approximation using AudioContext -> WAV)
export const extractAudio = async (file: File): Promise<Blob> => {
    const arrayBuffer = await file.arrayBuffer();
    const audioContext = new (window.AudioContext || (window as any).webkitAudioContext)();
    const audioBuffer = await audioContext.decodeAudioData(arrayBuffer);

    // Encode to WAV (simple structure)
    const wavBlob = bufferToWave(audioBuffer, audioBuffer.length);
    return wavBlob;
};

/**
 * Splits an audio file into chunks of specified duration (in seconds)
 * Returns an array of WAV Blobs.
 */
export const splitAudioFile = async (file: File, chunkDurationSec: number = 120): Promise<Blob[]> => {
    const arrayBuffer = await file.arrayBuffer();
    const audioContext = new (window.AudioContext || (window as any).webkitAudioContext)();
    const audioBuffer = await audioContext.decodeAudioData(arrayBuffer);
    
    const chunks: Blob[] = [];
    const sampleRate = audioBuffer.sampleRate;
    const channels = audioBuffer.numberOfChannels;
    const chunkLengthFrames = chunkDurationSec * sampleRate;
    const totalDuration = audioBuffer.duration;
    
    // Iterate through the buffer and slice it
    for (let startFrame = 0; startFrame < audioBuffer.length; startFrame += chunkLengthFrames) {
      const endFrame = Math.min(startFrame + chunkLengthFrames, audioBuffer.length);
      const frameCount = endFrame - startFrame;
      
      // Create a new buffer for this chunk
      const newBuffer = audioContext.createBuffer(channels, frameCount, sampleRate);
      
      for (let i = 0; i < channels; i++) {
         const channelData = audioBuffer.getChannelData(i);
         // Copy segment data. 
         // Note: .slice() on Float32Array creates a new view/copy which is safe
         const segmentData = channelData.slice(startFrame, endFrame);
         newBuffer.copyToChannel(segmentData, i);
      }
      
      chunks.push(bufferToWave(newBuffer, frameCount));
    }
    
    return chunks;
};

/**
 * Formats seconds back to MM:SS or HH:MM:SS string
 */
export const formatTimestamp = (totalSeconds: number): string => {
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = Math.floor(totalSeconds % 60);

    const pad = (num: number) => num.toString().padStart(2, '0');

    if (hours > 0) {
        return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
    }
    return `${pad(minutes)}:${pad(seconds)}`;
};

/**
 * Helper to convert Blob to Base64
 */
export const blobToBase64 = (blob: Blob): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.readAsDataURL(blob);
      reader.onload = () => {
        const result = reader.result as string;
        const base64 = result.split(',')[1];
        resolve(base64);
      };
      reader.onerror = error => reject(error);
    });
};

// Simple WAV encoder
function bufferToWave(abuffer: AudioBuffer, len: number) {
    let numOfChan = abuffer.numberOfChannels;
    let length = len * numOfChan * 2 + 44;
    let buffer = new ArrayBuffer(length);
    let view = new DataView(buffer);
    let channels = [], i, sample, offset = 0, pos = 0;

    // write WAVE header
    setUint32(0x46464952);                         // "RIFF"
    setUint32(length - 8);                         // file length - 8
    setUint32(0x45564157);                         // "WAVE"

    setUint32(0x20746d66);                         // "fmt " chunk
    setUint32(16);                                 // length = 16
    setUint16(1);                                  // PCM (uncompressed)
    setUint16(numOfChan);
    setUint32(abuffer.sampleRate);
    setUint32(abuffer.sampleRate * 2 * numOfChan); // avg. bytes/sec
    setUint16(numOfChan * 2);                      // block-align
    setUint16(16);                                 // 16-bit (hardcoded in this parser)

    setUint32(0x61746164);                         // "data" - chunk
    setUint32(length - pos - 4);                   // chunk length

    // write interleaved data
    for(i = 0; i < abuffer.numberOfChannels; i++)
        channels.push(abuffer.getChannelData(i));

    while(pos < length) {
        for(i = 0; i < numOfChan; i++) {             // interleave channels
            sample = Math.max(-1, Math.min(1, channels[i][offset])); // clamp
            sample = (0.5 + sample < 0 ? sample * 32768 : sample * 32767)|0; // scale to 16-bit signed int
            view.setInt16(pos, sample, true);          // write 16-bit sample
            pos += 2;
        }
        offset++;                                     // next source sample
    }

    return new Blob([buffer], {type: "audio/wav"});

    function setUint16(data: any) {
        view.setUint16(pos, data, true);
        pos += 2;
    }

    function setUint32(data: any) {
        view.setUint32(pos, data, true);
        pos += 4;
    }
}