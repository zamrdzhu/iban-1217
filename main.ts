// Fastest Bulk IBAN Checksum Validator.
//
// One pass over the input bytes; no line is ever materialised as a
// string and nothing is allocated per line. Each line is handled in
// two phases: a short head phase reads the first four non-space
// characters (the two country letters and the two check digits,
// deciding XX INVALID / CC INVALID early when they are wrong), then
// a tight body loop folds every remaining character into the mod-97
// remainder. Spaces are skipped and a-z is folded to A-Z as bytes
// arrive. The head's four characters are folded in after the body,
// which is exactly the brief's "move the first four to the end"
// rearrangement: a digit contributes one decimal digit, a letter two
// (10-35), and the remainder is reduced mod 97 only when it grows
// large, so the common path is a multiply and an add. As soon as a
// line is known invalid (bad leading letters, a letter among the
// check digits, punctuation, or a 35th character) the rest of the
// line is skipped with a bare scan for the newline.

import { readFileSync, readdirSync, writeFileSync } from 'node:fs';

const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

let name = '';
for (const f of readdirSync(inDir)) {
  if (f.endsWith('.in')) { name = f; break; }
}
const buf = readFileSync(inDir + '/' + name);
const len = buf.length;

// Output: at most 11 bytes per line ("XX INVALID\n"); grow if the
// estimate (one line per 8 input bytes) turns out short.
let out = Buffer.allocUnsafe(Math.max(4096, (len >> 3) * 11 + 64));
let op = 0;

// Emit one answer line for country letters a,b; valid picks the word.
function emit(a, b, valid) {
  if (op + 11 > out.length) {
    const next = Buffer.allocUnsafe(out.length * 2);
    out.copy(next, 0, 0, op);
    out = next;
  }
  out[op++] = a;
  out[op++] = b;
  out[op++] = 32; // space
  if (valid) {
    out[op++] = 86; // V
    out[op++] = 65; // A
    out[op++] = 76; // L
    out[op++] = 73; // I
    out[op++] = 68; // D
  } else {
    out[op++] = 73; // I
    out[op++] = 78; // N
    out[op++] = 86; // V
    out[op++] = 65; // A
    out[op++] = 76; // L
    out[op++] = 73; // I
    out[op++] = 68; // D
  }
  out[op++] = 10; // \n
}

let i = 0;
while (i < len) {
  // ---- Head: first four non-space characters of the line. ----
  // head[k] holds the upper-cased byte, or -1 at end of line/input.
  let h0 = -1;
  let h1 = -1;
  let h2 = -1;
  let h3 = -1;
  let got = 0;
  while (got < 4 && i < len) {
    let c = buf[i++];
    if (c === 32) continue;
    if (c === 10) { i--; break; } // leave the newline for below
    if (c >= 97 && c <= 122) c -= 32;
    if (got === 0) h0 = c;
    else if (got === 1) h1 = c;
    else if (got === 2) h2 = c;
    else h3 = c;
    got++;
  }

  const ccOk = h0 >= 65 && h0 <= 90 && h1 >= 65 && h1 <= 90;
  if (!ccOk || h2 < 48 || h2 > 57 || h3 < 48 || h3 > 57) {
    // Fewer than two leading ASCII letters (XX), or the check
    // digits are not digits / the line is too short to have them
    // (CC INVALID when the letters are there). Either way the
    // answer is settled; skip to the newline.
    while (i < len && buf[i] !== 10) i++;
    if (i < len) i++;
    if (ccOk) emit(h0, h1, false);
    else emit(88, 88, false);
    continue;
  }

  // ---- Body: fold characters 5.. into the remainder. ----
  let n = 4; // non-space characters so far
  let rem = 0;
  let bad = false;
  while (i < len) {
    const c = buf[i++];
    if (c >= 48 && c <= 57) {
      rem = rem * 10 + (c - 48);
    } else if (c === 32) {
      continue;
    } else if (c === 10) {
      i--; // leave the newline for the shared line ending below
      break;
    } else {
      const u = c | 32; // fold A-Z and a-z together
      if (u >= 97 && u <= 122) {
        rem = rem * 100 + (u - 87); // A/a = 10 .. Z/z = 35
      } else {
        bad = true;
        break;
      }
    }
    n++;
    if (n > 34) { bad = true; break; }
    // Keep the remainder exact: below 9e13 a further *100 stays
    // under 2^53, so reducing here (rarely) loses nothing.
    if (rem > 90071992547409) rem %= 97;
  }

  if (bad) {
    while (i < len && buf[i] !== 10) i++;
    if (i < len) i++;
    emit(h0, h1, false);
    continue;
  }

  // Consume the newline (absent only on a final unterminated line).
  if (i < len) i++;

  if (n < 15) {
    emit(h0, h1, false);
  } else {
    // Fold the head in after the body; reduce first so the four
    // folds stay exact.
    rem %= 97;
    rem = rem * 100 + (h0 - 55);
    rem = rem * 100 + (h1 - 55);
    rem = rem * 10 + (h2 - 48);
    rem = rem * 10 + (h3 - 48);
    emit(h0, h1, rem % 97 === 1);
  }
}

writeFileSync(outDir + '/' + name.slice(0, -3) + '.out', out.subarray(0, op));
