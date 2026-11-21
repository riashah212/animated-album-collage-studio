import type {Album} from "./wall";
export const isPhoto = (a: Album) => a.id.startsWith("photo:");
