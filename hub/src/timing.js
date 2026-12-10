// How long a brief sign stays: a button's short sign (the quran page's «تفسير» failure sign, the app
// search bar's status icon) and a short message (the Reader's toast, the app bar's tooltip after a tap).
// One value for every page and the app (which imports it as @i360/timing). A delay before acting
// (ScienceGrid's pause before opening a site) is not a sign, and keeps its own.
export const BRIEF_MS = 2000;
