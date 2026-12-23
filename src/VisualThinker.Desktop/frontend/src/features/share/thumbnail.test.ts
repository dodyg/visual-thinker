import { expect, test } from "vitest";
import { withThumbnail } from "./thumbnail";

const page = '<!doctype html>\n<head>\n<meta charset="utf-8">\n</head>';

test("the thumbnail goes into the head, and the page is unchanged without one", () => {
  expect(withThumbnail(page, "data:image/jpeg;base64,AAAA")).toContain(
    '<meta charset="utf-8">\n<meta name="vt-thumbnail" content="data:image/jpeg;base64,AAAA">',
  );
  expect(withThumbnail(page, undefined)).toBe(page);
});
