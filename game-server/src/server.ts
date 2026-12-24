import { defineRoom, defineServer } from "@colyseus/core";
import { WebSocketTransport } from "@colyseus/ws-transport";
import express from "express";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { MatchRoom } from "./rooms/MatchRoom";

const CLIENT_BUILD = fileURLToPath(new URL("../../client/dist", import.meta.url));

export function createServer(options: { debugCommands: boolean }) {
  MatchRoom.debugCommands = options.debugCommands;
  return defineServer({
    transport: new WebSocketTransport(),
    rooms: { match: defineRoom(MatchRoom) },
    express: (app) => {
      app.get("/health", (_req, res) => void res.send("ok"));
      // When the client has been built, one server hosts the whole game.
      if (existsSync(CLIENT_BUILD)) app.use(express.static(CLIENT_BUILD));
    },
  });
}
