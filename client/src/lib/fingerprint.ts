// ----------------------------------------------------------------------------------
//  Name:    fingerprint.ts
//  Author:  Mark Casey
//
//  Purpose: A short text that stands for a JSON document, to see later whether it was changed.
//
//  Exported API:
//   • printOf()                    → Promise<string>
// ----------------------------------------------------------------------------------

// The same for the same JSON, however it is laid out.
export async function printOf(text: string): Promise<string> {

  let same = text;

  try {

    same = JSON.stringify(JSON.parse(text));

  } catch { /* not JSON: its text counts */ }

  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(same));
  return [...new Uint8Array(hash)].slice(0, 8).map((b) => b.toString(16).padStart(2, '0')).join('');

}
