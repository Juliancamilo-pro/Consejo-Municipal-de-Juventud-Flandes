import express from 'express';
import { registerChatRoomsRoutes } from './chat/chatRoomsRoutes.ts';
import { registerChatMessagesRoutes } from './chat/chatMessagesRoutes.ts';
import { registerChatMediaRoutes } from './chat/chatMediaRoutes.ts';
import { registerChatCitizenRoutes } from './chat/chatCitizenRoutes.ts';

export function registerChatRoutes(app: express.Express) {
  registerChatRoomsRoutes(app);
  registerChatMessagesRoutes(app);
  registerChatMediaRoutes(app);
  registerChatCitizenRoutes(app);
}
