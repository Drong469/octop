/**
 * Knowledge-base folder UI helpers.
 * Path math lives in ``utils/knowledgePath``; this module re-exports it and
 * keeps DOM-aware folder-open gating for the KB page.
 */

import {
  knowledgePathParent,
  normalizeKnowledgePath,
} from "../../utils/knowledgePath";

export {
  isDirectKnowledgeChild,
  joinKnowledgePath,
  knowledgeBasename,
  knowledgeBreadcrumb,
  knowledgePathParent,
  normalizeKnowledgePath,
} from "../../utils/knowledgePath";

type KnowledgeTreeSource = {
  path?: string | null;
  filename: string;
  is_dir?: boolean;
};

export function knowledgeDocumentPath(document: KnowledgeTreeSource): string {
  try {
    return normalizeKnowledgePath(document.path || document.filename);
  } catch {
    return "";
  }
}

/**
 * Whether folder `folderPath` ("" is the root) can receive `moving`: not the
 * folder it is already in, and for a folder not itself or anything below it.
 */
export function canMoveKnowledgeEntryTo(
  moving: KnowledgeTreeSource,
  folderPath: string,
): boolean {
  const path = knowledgeDocumentPath(moving);
  if (!path || folderPath === knowledgePathParent(path)) return false;
  return !(
    moving.is_dir &&
    (folderPath === path || folderPath.startsWith(`${path}/`))
  );
}

/** Folder paths that can be offered as move targets, excluding the root. */
export function knowledgeMoveTargets(
  documents: KnowledgeTreeSource[],
): string[] {
  const folders = new Set<string>();
  const addWithAncestors = (path: string) => {
    if (!path) return;
    let acc = "";
    for (const part of path.split("/")) {
      acc = acc ? `${acc}/${part}` : part;
      folders.add(acc);
    }
  };
  for (const document of documents) {
    const path = knowledgeDocumentPath(document);
    if (!path) continue;
    addWithAncestors(document.is_dir ? path : knowledgePathParent(path));
  }
  return [...folders].sort((a, b) => a.localeCompare(b));
}

export function shouldOpenKnowledgeFolder(
  isDir: boolean,
  event?: { target?: EventTarget | null },
): boolean {
  if (!isDir) return false;
  const target = event?.target;
  if (target instanceof Element && target.closest("[data-kb-doc-actions]")) {
    return false;
  }
  return true;
}
