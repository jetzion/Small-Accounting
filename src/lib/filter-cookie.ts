/** The cookie holding a list page's last query string. */
export const filterCookie = (path: string) => `filter${path.replaceAll("/", "-")}`;
