import React from 'react';
import { VideoEntry } from '../types';
import { getEmbeddableVideoInfo } from '../utils/videoAccess';
import { X, ExternalLink, Play } from 'lucide-react';

interface VideoPlayerModalProps {
  video: VideoEntry | null;
  onClose: () => void;
}

export const VideoPlayerModal: React.FC<VideoPlayerModalProps> = ({ video, onClose }) => {
  if (!video) return null;

  const embedInfo = getEmbeddableVideoInfo(video.videoUrl);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-zinc-900 border border-zinc-800 rounded-2xl max-w-3xl w-full p-5 sm:p-6 relative shadow-2xl space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-lg sm:text-xl font-black text-white truncate">
              {video.title}
            </h2>
            {video.techniqueName && (
              <p className="text-xs text-zinc-400 font-mono mt-0.5 truncate">
                {video.techniqueName}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-zinc-950 border border-zinc-800 text-zinc-400 hover:text-white transition-colors shrink-0"
            aria-label="Close video player"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="aspect-video w-full bg-zinc-950 border border-zinc-800 rounded-xl overflow-hidden flex items-center justify-center">
          {(embedInfo.kind === 'youtube' || embedInfo.kind === 'vimeo') && embedInfo.src ? (
            <iframe
              src={embedInfo.src}
              title={video.title}
              className="w-full h-full"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
              allowFullScreen
            />
          ) : embedInfo.kind === 'direct' && embedInfo.src ? (
            <video
              src={embedInfo.src}
              controls
              autoPlay
              playsInline
              className="w-full h-full bg-black"
            />
          ) : embedInfo.src ? (
            <div className="p-6 text-center space-y-4">
              <div className="w-14 h-14 rounded-full bg-red-600/20 border border-red-600/40 flex items-center justify-center text-red-500 mx-auto">
                <Play className="w-6 h-6 fill-current ml-0.5" />
              </div>
              <div className="space-y-1">
                <div className="text-sm font-bold text-white">External Video Link</div>
                <p className="text-xs text-zinc-400 max-w-md mx-auto">
                  This video host opens in an external player tab.
                </p>
              </div>
              <a
                href={embedInfo.src}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-red-600 hover:bg-red-500 text-white text-xs font-black uppercase tracking-wider rounded-xl transition-colors"
              >
                <span>Open Video</span>
                <ExternalLink className="w-4 h-4" />
              </a>
            </div>
          ) : (
            <p className="text-xs text-zinc-500">Video link unavailable.</p>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-3 py-1 rounded-full bg-red-600 text-white text-xs font-black tracking-wide">
              {video.level}
            </span>
            <span className="px-3 py-1 rounded-full bg-zinc-950 border border-zinc-700 text-zinc-200 text-xs font-bold">
              {video.beltSection}
            </span>
          </div>

          {embedInfo.src && (
            <a
              href={video.videoUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs font-mono text-zinc-400 hover:text-white inline-flex items-center gap-1.5 transition-colors"
            >
              <span>Open source link</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
        </div>

        {video.description && (
          <p className="text-xs text-zinc-300 leading-relaxed bg-zinc-950/70 border border-zinc-800 rounded-xl p-3.5">
            {video.description}
          </p>
        )}
      </div>
    </div>
  );
};
