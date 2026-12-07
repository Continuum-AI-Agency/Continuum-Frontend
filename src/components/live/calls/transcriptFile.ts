// A transcript file as text: .txt / .vtt / .srt as they are, a .docx's paragraphs (word/document.xml
// inside the zip, one line per paragraph). Read in the browser; only the text is sent.

import type { LiveCallFormat } from '@continuum/contracts';
import { strFromU8, unzipSync } from 'fflate';

export function formatOfName(name: string): LiveCallFormat | null {
  const ext = name.toLowerCase().split('.').pop();
  return ext === 'txt' || ext === 'vtt' || ext === 'srt' || ext === 'docx' ? ext : null;
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

/** The text of a .docx's main document: one line per paragraph, tabs and breaks kept. */
export function docxText(bytes: Uint8Array): string {
  const files = unzipSync(bytes, { filter: (file) => file.name === 'word/document.xml' });
  const xml = files['word/document.xml'];
  if (!xml) throw new Error('word/document.xml missing');
  return strFromU8(xml)
    .replace(/<w:tab\/>/g, '\t')
    .replace(/<w:br\/>/g, '\n')
    .replace(/<\/w:p>/g, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&(amp|lt|gt|quot|apos);/g, (_, name: string) => ENTITIES[name] ?? '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export async function readTranscriptFile(
  file: File,
): Promise<{ format: LiveCallFormat; text: string } | null> {
  const format = formatOfName(file.name);
  if (!format) return null;
  if (format === 'docx')
    return { format, text: docxText(new Uint8Array(await file.arrayBuffer())) };
  return { format, text: await file.text() };
}

/** The format of pasted text: a WebVTT header, SRT cue timings, or plain text. */
export function formatOfText(text: string): LiveCallFormat {
  const head = text.replace(/^﻿/, '').trimStart();
  if (head.startsWith('WEBVTT')) return 'vtt';
  if (/^\d+\s*\r?\n\d{1,2}:\d{2}:\d{2},\d{3}\s+-->/.test(head)) return 'srt';
  return 'txt';
}
