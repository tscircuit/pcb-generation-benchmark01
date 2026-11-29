import { expect, test } from "bun:test";
import { distance, primitive, roundedRect } from "../src/evaluation/geometry";

test("near-capsule and colinear polygons do not act as infinite strips", () => {
  expect(
    distance(
      roundedRect(0, 0, 4, 2.0000004, 0, 1, ["top"], "a"),
      primitive([[2.5, 0]], 0, ["top"], "b"),
    ),
  ).toBeCloseTo(0.5, 6);
  expect(
    distance(
      roundedRect(0, 0, 4, 2, 45, 0.9999998, ["top"], "a"),
      primitive([[3 * Math.SQRT1_2, 3 * Math.SQRT1_2]], 0, ["top"], "b"),
    ),
  ).toBeCloseTo(1, 5);
  expect(
    distance(
      primitive(
        [
          [0, 0],
          [1, 0],
          [2, 0],
        ],
        0,
        ["top"],
        "a",
      ),
      primitive([[10, 0]], 0, ["top"], "b"),
    ),
  ).toBeCloseTo(8, 10);
});
