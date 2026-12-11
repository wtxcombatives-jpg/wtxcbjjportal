import { GoogleGenAI } from '@google/genai';
import { extractBearerToken, verifyFirebaseIdToken } from './_stripe/utils.js';

async function handleCoach(req: any, res: any) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed. Use POST.' });
  }

  const idToken = extractBearerToken(req);
  if (!idToken) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  const verifiedUser = await verifyFirebaseIdToken(idToken);
  if (!verifiedUser || !verifiedUser.emailVerified) {
    return res.status(401).json({ error: 'Invalid or unverified Firebase session' });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
    const { prompt, history, beltLevel, academyContact, scheduleSummary } = body;

    if (!prompt || typeof prompt !== 'string' || prompt.trim().length > 4000) {
      return res.status(400).json({ error: 'Valid prompt is required' });
    }

    const ai = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY || '',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const allowedBelts = ['White', 'Blue', 'Purple', 'Brown', 'Black'];
    const safeBelt =
      typeof beltLevel === 'string' && allowedBelts.includes(beltLevel)
        ? beltLevel
        : 'Blue';

    const cleanStr = (v: unknown, max: number, fallback = '') =>
      typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : fallback;

    const ac = academyContact && typeof academyContact === 'object' ? academyContact : {};
    const academyName = cleanStr(ac.academyName, 120, 'West Texas Combatives');
    const shortName = cleanStr(ac.shortName, 40, 'WTXC');
    const ownerName = cleanStr(ac.ownerName, 120, 'Coach Jerimie Fry');
    const streetAddress = cleanStr(ac.streetAddress, 200, '');
    const city = cleanStr(ac.city, 80, 'San Angelo');
    const state = cleanStr(ac.state, 40, 'Texas');
    const zipCode = cleanStr(ac.zipCode, 20, '');
    const phone = cleanStr(ac.phone, 40, '');
    const email = cleanStr(ac.email, 254, 'wtxcombatives@gmail.com');
    const facebookHandle = cleanStr(ac.facebookHandle, 160, '');

    const cityState = [city, state].filter(Boolean).join(', ');
    const fullAddress =
      [streetAddress, cityState, zipCode].filter(Boolean).join(', ') ||
      'our academy (see Admin Settings for full street address)';

    const safeSchedule = Array.isArray(scheduleSummary)
      ? scheduleSummary
          .slice(0, 12)
          .map((line: unknown) => cleanStr(line, 180))
          .filter(Boolean)
      : [];

    const systemInstruction = `You are the official AI Jiu-Jitsu & Academy Messenger for ${academyName} (${shortName}), owned and led by Head Coach ${ownerName}. Never invent fictional instructors or claim the gym is in Lubbock, Texas.

Official Academy Contact & Location Info (from Admin Settings):
- Academy Name: ${academyName} (${shortName})
- Owner / Head Instructor: ${ownerName}
- Gym Address: ${fullAddress}
${phone ? `- Phone: ${phone}\n` : ''}- Email: ${email}
${facebookHandle ? `- Facebook: ${facebookHandle}\n` : ''}${safeSchedule.length > 0 ? `- Upcoming Class Schedule:\n  ${safeSchedule.join('\n  ')}\n` : ''}- Programs: Fundamental Combatives (Lessons 1-36 covering positional control, escapes, sweeps, submissions, takedowns, and clinches), Master Class (Stripes 1-4), Youth & Adult programs, and Open Mat.

Guidelines:
1. Answer basic Brazilian Jiu-Jitsu questions and explain how to fix/correct BJJ techniques with clear, concise leverage, framing, grip placement, hip alignment, and safety cues tailored for a ${safeBelt} belt practitioner.
2. When asked about our gym location, phone number, email, Facebook handle, or schedule, provide the exact official contact information listed above.
3. End EVERY response cleanly with this exact closing sentence (do not invent a different coach name or location):
If you would like more information, speak with ${ownerName} at ${shortName} located at ${fullAddress}, during the next training session.`;

    const contents =
      history && Array.isArray(history) && history.length > 0
        ? [
            ...history.slice(-12).map((h: any) => ({
              role: h.role === 'model' ? 'model' : 'user',
              parts: [{ text: String(h.text || '').slice(0, 2000) }],
            })),
            { role: 'user', parts: [{ text: prompt.trim() }] },
          ]
        : prompt.trim();

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents,
      config: { systemInstruction },
    });

    return res.status(200).json({ text: response.text || 'No response generated.' });
  } catch (error: any) {
    console.error('Gemini API Error:', error?.message || error);
    return res.status(500).json({ error: error?.message || 'Failed to generate AI coaching response' });
  }
}

export default async function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store');
  const parsedBody =
    typeof req.body === 'string'
      ? (() => {
          try {
            return JSON.parse(req.body || '{}');
          } catch {
            return {};
          }
        })()
      : req.body || {};
  const action = String(req.query?.action || parsedBody?.action || 'coach')
    .trim()
    .toLowerCase();

  if (action === 'coach') {
    return handleCoach(req, res);
  }
  return res.status(400).json({ error: `Unknown AI action: ${action}` });
}
