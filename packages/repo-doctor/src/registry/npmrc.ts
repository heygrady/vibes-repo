/** Just enough of npm's ini for `~/.npmrc`: `key=value` lines, `key[]=value` for lists. */

const LINE = /^\s*([^;#=\s][^=]*?)\s*=\s*(.*?)\s*$/;

function pairs(text: string): { key: string; value: string; line: number }[] {
  return text.split("\n").flatMap((line, i) => {
    const m = LINE.exec(line);
    return m ? [{ key: m[1] ?? "", value: m[2] ?? "", line: i }] : [];
  });
}

/** The last value for `key` (npm reads the last one), or undefined. */
export function getIni(text: string, key: string): string | undefined {
  return pairs(text)
    .filter((p) => p.key === key)
    .at(-1)?.value;
}

/** Every value of a list key (`min-release-age-exclude[]`). */
export function getIniList(text: string, key: string): string[] {
  return pairs(text)
    .filter((p) => p.key === `${key}[]`)
    .map((p) => p.value);
}

const append = (text: string, line: string): string => {
  const body = text.trimEnd();
  return `${body}${body ? "\n" : ""}${line}\n`;
};

/** `text` with `key=value`: its last line replaced, or one added. */
export function setIni(text: string, key: string, value: string): string {
  const hit = pairs(text)
    .filter((p) => p.key === key)
    .at(-1);
  if (!hit) return append(text, `${key}=${value}`);
  const lines = text.split("\n");
  lines[hit.line] = `${key}=${value}`;
  return lines.join("\n");
}

/** `text` with `value` in the list `key`, added when it is not there. */
export function addIniList(text: string, key: string, value: string): string {
  return getIniList(text, key).includes(value) ? text : append(text, `${key}[]=${value}`);
}
