const ZW = "\u200B";

const delimiters = /<(?=%)|%(?=>)/g;

const edgeOpen = /^%/;

const edgeClose = /<$/;

export function inertTemplateText(text: string): string {
  const inner = text.replace(delimiters, (char) => char + ZW);
  const lead = edgeOpen.test(inner) ? ZW : "";
  const tail = edgeClose.test(inner) ? ZW : "";
  return lead || tail || inner !== text ? lead + inner + tail : text;
}

export function inertLoreText(text: string): string {
  const inert = inertTemplateText(text);
  return inert.startsWith("@@") ? `@${ZW}${inert.slice(1)}` : inert;
}
