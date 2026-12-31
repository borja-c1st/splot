// Puts the opened lessons together into one list of situations and one of everything that can be practised.
export function makeLibrary(lessons) {
  const situations = [], items = new Map(), clips = new Map(), first = [];
  for (const { lesson, clips: recordings = [] } of [...lessons].sort((a, b) => a.lesson.pack.localeCompare(b.lesson.pack))) {
    for (const s of lesson.situations) {
      if (situations.some((x) => x.id === s.id)) throw new Error(`"${s.id}" is in the lessons twice`);
      const lines = s.lines.map((l) => ({ ...l, situation: s.id }));
      const endings = s.endings.map((e) => ({ ...e, role: 'end', situation: s.id }));
      situations.push({ ...s, lines, endings });
      for (const item of [...lines, ...endings]) {
        if (items.has(item.id)) throw new Error(`"${item.id}" is in the lessons twice`);
        items.set(item.id, item);
      }
    }
    if (!first.length) first.push(...(lesson.first ?? []));
    for (const c of recordings) {
      if (clips.has(c.id)) throw new Error(`recording "${c.id}" is in the lessons twice`);
      clips.set(c.id, c);
    }
  }
  return { situations, items, clips, first: first.filter((id) => items.has(id)) };
}
