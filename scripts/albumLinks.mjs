// Only use album URLs attached to releases of the selected MusicBrainz group.
// Prefer an active, standard digital edition over reissues and deluxe editions.
export function releaseLink(releases) {
  const choices = [];
  for (const release of releases ?? []) {
    if (release.status && release.status !== "Official") continue;
    for (const rel of release.relations ?? []) {
      if (rel.ended) continue;
      const match = rel.url?.resource?.match(
        /^https:\/\/open\.spotify\.com\/(?:intl-[a-z-]+\/)?album\/([a-zA-Z0-9]{22})(?:[/?#]|$)/,
      );
      if (!match) continue;
      const edition = release.title + " " + (release.disambiguation ?? "");
      const score =
        (/deluxe|anniversary|expanded|bonus|remaster/i.test(edition) ? 0 : 4) +
        (release.country === "XW" ? 2 : 0) +
        (release.country === "US" ? 1 : 0);
      choices.push({ id: match[1], score });
    }
  }
  return choices.sort((a, b) => b.score - a.score)[0]?.id ?? null;
}
