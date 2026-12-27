import * as api from "src/index";
import type { WebSocketAdapterOptions, WebSocketLike } from "src/index";
import { expect, expectTypeOf, test } from "vitest";

test("the package exposes the adapter factory", () => {
  expect(Object.keys(api)).toEqual(["websocket"]);
});

test("a socket class of another runtime fits, also when its states are plain numbers", () => {
  type OtherSocket = Pick<WebSocket, "send" | "close" | "addEventListener"> & {
    OPEN: number;
    readyState: number;
  };

  expectTypeOf<OtherSocket>().toExtend<WebSocketLike>();
  expectTypeOf<typeof WebSocket>().toExtend<
    NonNullable<WebSocketAdapterOptions["webSocket"]>
  >();
});
