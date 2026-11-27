import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  AI_SITE_STYLE_PRESETS,
  sanitizeGeneratedSiteHtml,
  type AiSiteStylePresetId,
} from '../src/utils/aiSiteUtils.ts';

let cachedClient: GoogleGenAI | null = null;

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Add GEMINI_API_KEY to Settings > Secrets to generate AI websites.',
    );
  }
  if (!cachedClient) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedClient;
}

export interface GeneratedWebsiteBundle {
  title: string;
  summary: string;
  htmlContent: string;
}

export async function generateAiWebsiteWithGemini(params: {
  fqdn: string;
  prompt: string;
  stylePreset: AiSiteStylePresetId;
  existingHtml?: string;
}): Promise<GeneratedWebsiteBundle> {
  const ai = getGeminiClient();
  const preset =
    AI_SITE_STYLE_PRESETS.find((p) => p.id === params.stylePreset) ?? AI_SITE_STYLE_PRESETS[0];

  const systemInstruction = [
    'You are a senior web designer and frontend engineer generating complete, production-grade single-file responsive websites hosted on AXDOMAINS.',
    'Output a complete HTML5 document (<!doctype html>...</html>) with embedded <style> CSS inside <head>.',
    'STRICT SAFETY & RELIABILITY RULES:',
    '1. NEVER include <script> tags, inline event handlers (onclick=, onload=, etc.), or javascript: links.',
    '2. NEVER use broken external image URLs. Use crisp inline SVG illustrations/icons and CSS gradients/patterns instead.',
    '3. Make the site look handcrafted, crisp, responsive for both desktop and mobile (using CSS Grid/Flexbox and @media queries), with strong typography, balanced whitespace, accessible color contrast, sticky header nav, hero section, feature cards/showcase, interactive CSS <details> FAQ/accordions, and clean footer.',
    '4. Tailor every headline, metric, section, server/product card, and CTA authentically to the user prompt and domain name.',
  ].join('\n');

  const userMessage = params.existingHtml
    ? [
        `Target Domain: ${params.fqdn}`,
        `Style Preset: ${preset.label} (${preset.hint})`,
        `Refinement Request: ${params.prompt}`,
        '',
        'Update and improve the existing website HTML below according to the refinement request while preserving responsive layout and inline CSS quality:',
        params.existingHtml.slice(0, 32000),
      ].join('\n')
    : [
        `Target Domain: ${params.fqdn}`,
        `Style Preset: ${preset.label} (${preset.hint})`,
        `Website Brief: ${params.prompt}`,
        '',
        'Build a complete, high-craft multi-section responsive website tailored specifically to this domain and brief.',
      ].join('\n');

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: userMessage,
    config: {
      systemInstruction,
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          title: {
            type: Type.STRING,
            description: 'Short page title (max 80 characters)',
          },
          summary: {
            type: Type.STRING,
            description: 'Concise 1-sentence summary of the generated website sections and design.',
          },
          htmlContent: {
            type: Type.STRING,
            description:
              'Complete valid HTML5 document starting with <!doctype html> with embedded <style> CSS and no <script> tags.',
          },
        },
        required: ['title', 'summary', 'htmlContent'],
      },
    },
  });

  const rawText = response.text?.trim();
  if (!rawText) {
    throw new Error('Gemini returned an empty website generation payload.');
  }

  let parsed: { title?: string; summary?: string; htmlContent?: string };
  try {
    parsed = JSON.parse(rawText) as { title?: string; summary?: string; htmlContent?: string };
  } catch {
    throw new Error('Failed to parse structured website output from Gemini.');
  }

  if (!parsed.htmlContent || parsed.htmlContent.trim().length < 40) {
    throw new Error('Gemini did not produce valid HTML website content.');
  }

  return {
    title: (parsed.title || params.fqdn).trim().slice(0, 120),
    summary: (parsed.summary || `Generated responsive site for ${params.fqdn}`).trim().slice(0, 300),
    htmlContent: sanitizeGeneratedSiteHtml(parsed.htmlContent).slice(0, 95000),
  };
}
