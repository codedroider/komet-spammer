import { chat, runtime, storage, ui } from 'komet:api';

const BOLD_UPPER = 0x1d5d4;
const BOLD_LOWER = 0x1d5ee;
const BOLD_DIGIT = 0x1d7ec;

const ITALIC_UPPER = 0x1d608;
const ITALIC_LOWER = 0x1d622;

const MONO_UPPER = 0x1d670;
const MONO_LOWER = 0x1d68a;
const MONO_DIGIT = 0x1d7f6;

function mapChars(text, upperStart, lowerStart, digitStart = null) {
  let result = '';
  for (const ch of text) {
    const code = ch.codePointAt(0);
    if (code >= 65 && code <= 90) {
      result += String.fromCodePoint(upperStart + (code - 65));
    } else if (code >= 97 && code <= 122) {
      result += String.fromCodePoint(lowerStart + (code - 97));
    } else if (digitStart !== null && code >= 48 && code <= 57) {
      result += String.fromCodePoint(digitStart + (code - 48));
    } else {
      result += ch;
    }
  }
  return result;
}

function toBold(text) {
  return mapChars(text, BOLD_UPPER, BOLD_LOWER, BOLD_DIGIT);
}

function toItalic(text) {
  return mapChars(text, ITALIC_UPPER, ITALIC_LOWER);
}

function toMono(text) {
  return mapChars(text, MONO_UPPER, MONO_LOWER, MONO_DIGIT);
}

function toStrike(text) {
  let result = '';
  for (const ch of text) {
    result += ch === ' ' || ch === '\n' ? ch : ch + '\u0336';
  }
  return result;
}

function unescapeText(raw) {
  let text = String(raw ?? '').trim();
  if (
    text.length >= 2 &&
    ((text.startsWith('"') && text.endsWith('"')) ||
      (text.startsWith("'") && text.endsWith("'")))
  ) {
    text = text.slice(1, -1);
  }

  return text
    .replace(/\\n/g, '\n')
    .replace(/\\t/g, '\t')
    .replace(/\\"/g, '"')
    .replace(/\\'/g, "'")
    .replace(/\\\\/g, '\\');
}

function formatText(text) {
  return text
    .split('\n')
    .map((line) => {
      const headingMatch = line.match(/^(#{1,6})\s+(.+)$/);
      if (headingMatch) {
        return `# ${headingMatch[2]}`;
      }
      return line;
    })
    .join('\n')
    .replace(/```([\s\(\S\)]+?)```/g, (_, p1) => toMono(p1))
    .replace(/`([^`\n]+)`/g, (_, p1) => toMono(p1))
    .replace(/\*\*([^*\n]+)\*\*/g, (_, p1) => toBold(p1))
    .replace(/\*([^*\n]+)\*/g, (_, p1) => toBold(p1))
    .replace(/_([^_\n]+)_/g, (_, p1) => toItalic(p1))
    .replace(/~~([^~\n]+)~~/g, (_, p1) => toStrike(p1))
    .replace(/~([^~\n]+)~/g, (_, p1) => toStrike(p1))
    .replace(/(^|\s)-([^\s-\n][^\n]*?[^\s-\n]|[^\s-\n])-(?=\s|$)/g, (_, pre, p1) => pre + toStrike(p1));
}

function randomDelay(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

export async function stopspam(context) {
  if (context.apiVersion < 1) {
    throw new Error('unsupported komet api');
  }

  await storage.set('active_run_id', '');
  await ui.notify('spam stopped');
}

export async function spam(context) {
  if (context.apiVersion < 1) {
    throw new Error('unsupported komet api');
  }

  const args = context.arguments || {};
  const count = parseInt(String(args.count ?? '').trim(), 10);
  const rawText = args.text ?? args.payload ?? '';
  const finalText = formatText(unescapeText(rawText));

  if (Number.isNaN(count) || count < 1) {
    await ui.notify('enter a valid count starting from 1');
    return;
  }

  if (!finalText) {
    await ui.notify('message text cannot be empty');
    return;
  }

  if (!(await runtime.isOnline())) {
    await ui.notify('no connection to server');
    return;
  }

  const runId = `${Date.now()}_${Math.random().toString(36).slice(2)}`;
  await storage.set('active_run_id', runId);

  for (let i = 0; i < count; i++) {
    if (!(await runtime.isActive())) {
      return;
    }

    const currentRunId = await storage.get('active_run_id');
    if (currentRunId !== runId) {
      return;
    }

    try {
      await chat.sendText(finalText);
    } catch (error) {
      const msg = String(error?.message || error).toLowerCase();
      await ui.notify(`error on message ${i + 1}: ${msg}`);
      return;
    }

    if (i < count - 1) {
      await runtime.sleep(randomDelay(75, 100));
    }
  }
}