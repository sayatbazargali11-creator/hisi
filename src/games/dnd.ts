import type { Modifier } from "@dnd-kit/core";

/** Тізім карточкасы тек тігінен жылжиды */
export const restrictToVertical: Modifier = ({ transform }) => ({ ...transform, x: 0 });
