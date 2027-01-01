// ----------------------------------------------------------------------------------
//  Name:    md-links.ts
//  Author:  Mark Casey
//
//  Purpose: Links between Markdown files: keeps them right when a file, or a text from it, goes to
//           another folder.
//
//  Exported API:
//   • relativeLink()               → string
//   • relink(), relinkFolder()     → string
// ----------------------------------------------------------------------------------

// ── Constants ──────────────────────────────────────────────
const LINK = /\]\(([^)\s#]+)(#[^)\s]*)?\)/g;

// ── Paths ──────────────────────────────────────────────────
const dirOf = (path: string) => path.split('/').slice(0, -1);

// The path a link in a folder goes to; null when that is outside the root folder.
function resolve(dir: string[], link: string): string | null {

  const out = [...dir];

  for (const part of link.split('/')) {

    if (part === '..') {

      if (!out.length) {

        return null;

      }

      out.pop();

    } else if (part && part !== '.') {

      out.push(part);

    }

  }

  return out.join('/');

}

//
// How a file links to another one.
// @param at - the file with the link; both paths are in the root folder
//
export function relativeLink(at: string, path: string): string {

  const dir = dirOf(at), to = path.split('/');
  let same = 0;

  while (same < dir.length && same < to.length - 1 && dir[same] === to[same]) {

    same++;

  }

  return [...dir.slice(same).map(() => '..'), ...to.slice(same)].join('/');

}

// ── Links in a text ────────────────────────────────────────
//
// Corrects the links in a text when it goes to another file, or when a file it links to moves.
// @param at, then - the file with the text now, and after that
// @param from, to - the file that moves; leave them out when only the text goes somewhere else
//
export function relink(text: string, at: string, then: string, from?: string, to?: string): string {

  return text.replace(LINK, (all, link: string, anchor: string | undefined) => {

    const path = /^([a-z][a-z0-9+.-]*:|\/)/i.test(link) ? null : resolve(dirOf(at), link);

    if (path === null || (path !== from && at === then)) {

      return all;

    }

    return `](${relativeLink(then, path === from && to !== undefined ? to : path)}${link.endsWith('/') ? '/' : ''}${anchor ?? ''})`;

  });

}

//
// Corrects the links in a text to a folder that gets another name, and to everything in it. Links that
// still lead there, such as those between files that move together, stay as they are.
// @param at - the file with the text, by its old path
//
export function relinkFolder(text: string, at: string, from: string, to: string): string {

  const moved = (path: string) => (path === from || path.startsWith(`${from}/`) ? to + path.slice(from.length) : path), then = moved(at);

  return text.replace(LINK, (all, link: string, anchor: string | undefined) => {

    const path = /^([a-z][a-z0-9+.-]*:|\/)/i.test(link) ? null : resolve(dirOf(at), link);

    if (path === null || resolve(dirOf(then), link) === moved(path)) {

      return all;

    }

    return `](${relativeLink(then, moved(path))}${link.endsWith('/') ? '/' : ''}${anchor ?? ''})`;

  });

}
