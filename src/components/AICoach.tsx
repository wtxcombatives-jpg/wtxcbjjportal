import React, { useState } from 'react';
import { AcademyContactConfig, ClassSession, UserProfile } from '../types';
import { DEFAULT_ACADEMY_CONTACT } from '../services/firestoreSheets';
import { auth } from '../firebase';
import { Bot, Send, User, Shield, Loader2 } from 'lucide-react';

interface AICoachProps {
  currentUser: UserProfile;
  academyContact?: AcademyContactConfig;
  classes?: ClassSession[];
}

interface Message {
  role: 'user' | 'model';
  text: string;
}

export const AICoach: React.FC<AICoachProps> = ({
  currentUser,
  academyContact,
  classes = [],
}) => {
  const contact = academyContact || DEFAULT_ACADEMY_CONTACT;
  const ownerName = contact.ownerName || 'Coach Jerimie Fry';
  const shortName = contact.shortName || 'WTXC';

  const [messages, setMessages] = useState<Message[]>([
    {
      role: 'model',
      text: `Osu ${currentUser.name}! I'm your ${shortName} AI BJJ Assistant, guided by ${ownerName}'s principles of leverage, framing, and control. Ask me basic Jiu-Jitsu questions, how to correct BJJ techniques, or about our academy address and contact info.`,
    },
  ]);
  const [inputPrompt, setInputPrompt] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const presets = [
    'How do I escape heavy side control pressure?',
    'How do I fix my closed guard armbar posture & hip angle?',
    `Where is ${shortName} located and how do I contact ${ownerName}?`,
    'What should I work on before moving up to the next belt?',
  ];

  const handleSendMessage = async (textToSend?: string) => {
    const promptText = textToSend || inputPrompt;
    if (!promptText.trim() || isLoading) return;

    const userMessage: Message = { role: 'user', text: promptText };
    const updatedMessages = [...messages, userMessage];
    setMessages(updatedMessages);
    if (!textToSend) setInputPrompt('');
    setIsLoading(true);

    try {
      const idToken = await auth.currentUser?.getIdToken();
      const scheduleSummary = classes
        .slice(0, 12)
        .map((c) => `${c.day} ${c.time}: ${c.title} (${c.type}) with ${c.instructor}`)
        .filter(Boolean);

      const response = await fetch('/api/ai?action=coach', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
        },
        body: JSON.stringify({
          prompt: promptText,
          history: messages,
          beltLevel: currentUser.belt,
          academyContact: contact,
          scheduleSummary,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Unable to generate AI coaching response');
      }

      setMessages([...updatedMessages, { role: 'model', text: data.text }]);
    } catch (err: any) {
      console.error(err);
      setMessages([
        ...updatedMessages,
        {
          role: 'model',
          text: `Osu! I'm having trouble connecting right now (${err?.message || 'network issue'}). If you would like more information, speak with ${ownerName} at ${shortName} during the next training session.`,
        },
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="space-y-6 pb-12 max-w-4xl mx-auto">
      <div>
        <div className="flex items-center gap-2 mb-1">
          <span className="text-xs font-black uppercase tracking-wider px-2.5 py-0.5 rounded bg-red-600/15 text-red-400 border border-red-600/35">
            {shortName} Academy AI
          </span>
        </div>
        <h1 className="text-2xl font-black uppercase tracking-wide text-white">
          {shortName} AI BJJ Coach &amp; Academy Messenger
        </h1>
        <p className="text-xs text-zinc-400 mt-1">
          Ask basic Jiu-Jitsu questions, technique corrections, or academy location &amp; contact details for {currentUser.belt} belt training.
        </p>
      </div>

      {/* Chat Container */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl flex flex-col h-[600px] shadow-xl overflow-hidden">
        
        {/* Header */}
        <div className="px-6 py-4 bg-zinc-950/80 border-b border-zinc-800 flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-red-600/15 border border-red-600/30 flex items-center justify-center text-red-500">
            <Bot className="w-5 h-5" />
          </div>
          <div>
            <div className="text-sm font-black uppercase tracking-wide text-white">
              {ownerName} · {shortName} AI
            </div>
            <div className="text-xs text-emerald-400 font-mono flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              <span>Online · Tailored for {currentUser.belt} Belt</span>
            </div>
          </div>
        </div>

        {/* Messages Stream */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {messages.map((msg, idx) => (
            <div
              key={idx}
              className={`flex items-start gap-3 ${msg.role === 'user' ? 'flex-row-reverse' : 'flex-row'}`}
            >
              <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${msg.role === 'user' ? 'bg-red-600 text-white' : 'bg-zinc-800 text-red-400 border border-zinc-700'}`}>
                {msg.role === 'user' ? <User className="w-4 h-4" /> : <Shield className="w-4 h-4" />}
              </div>

              <div className={`max-w-[80%] rounded-2xl p-4 text-xs md:text-sm leading-relaxed ${msg.role === 'user' ? 'bg-red-600 text-white font-medium' : 'bg-zinc-950/80 border border-zinc-800 text-zinc-200'}`}>
                {msg.text}
              </div>
            </div>
          ))}

          {isLoading && (
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-xl bg-zinc-800 text-red-400 border border-zinc-700 flex items-center justify-center">
                <Bot className="w-4 h-4 animate-spin" />
              </div>
              <div className="bg-zinc-950/80 border border-zinc-800 rounded-2xl p-4 text-xs text-zinc-400 font-mono flex items-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin text-red-500" />
                <span>Analyzing leverage angles and grip mechanics...</span>
              </div>
            </div>
          )}
        </div>

        {/* Presets */}
        <div className="px-6 py-2 bg-zinc-950/40 border-t border-zinc-800 flex items-center gap-2 overflow-x-auto">
          <span className="text-[11px] font-mono text-zinc-400 shrink-0 font-bold uppercase">Quick Prompts:</span>
          {presets.map((preset, idx) => (
            <button
              key={idx}
              onClick={() => handleSendMessage(preset)}
              disabled={isLoading}
              className="px-3 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs whitespace-nowrap border border-zinc-700 transition-colors disabled:opacity-50 font-medium"
            >
              {preset}
            </button>
          ))}
        </div>

        {/* Input Bar */}
        <div className="p-4 bg-zinc-950 border-t border-zinc-800 flex items-center gap-3">
          <input
            type="text"
            placeholder="Ask about sweeps, submissions, escapes, or gameplan..."
            value={inputPrompt}
            onChange={(e) => setInputPrompt(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleSendMessage()}
            disabled={isLoading}
            className="flex-1 bg-zinc-900 border border-zinc-800 rounded-xl px-4 py-3 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-red-600 disabled:opacity-50"
          />
          <button
            onClick={() => handleSendMessage()}
            disabled={isLoading || !inputPrompt.trim()}
            className="px-6 py-3 bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white font-black uppercase tracking-wider rounded-xl text-xs transition-colors shadow-lg shadow-red-600/30 flex items-center justify-center gap-2 shrink-0"
          >
            <Send className="w-4 h-4" />
            <span className="hidden sm:inline">Ask Coach</span>
          </button>
        </div>

      </div>
    </div>
  );
};
