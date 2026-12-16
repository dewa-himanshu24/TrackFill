import {
  jobIdSchema,
  problemSchema,
  reminderNotificationListSchema,
  reminderSchema,
  setReminderInputSchema,
} from '@trackfill/shared';
import type {
  FastifyBaseLogger,
  FastifyInstance,
  RawReplyDefaultExpression,
  RawRequestDefaultExpression,
  RawServerDefault,
} from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';

import type { RemindersService } from '../services/reminders-service.ts';
import { currentUserId } from './authenticate.ts';

const errors = {
  400: problemSchema,
  401: problemSchema,
  403: problemSchema,
  404: problemSchema,
  409: problemSchema,
};
const tags = ['reminders'];
const security = [{ session: [] }, { bearer: [] }];
const jobParams = z.object({ id: jobIdSchema });
const reminderParams = z.object({ id: z.uuid() });

type Routes = FastifyInstance<
  RawServerDefault,
  RawRequestDefaultExpression,
  RawReplyDefaultExpression,
  FastifyBaseLogger,
  ZodTypeProvider
>;

/** Set and cancel a job's reminder (ADR 0017). */
function jobReminderRoutes(routes: Routes, reminders: RemindersService): void {
  routes.put(
    '/api/v1/jobs/:id/reminder',
    {
      schema: {
        tags,
        security,
        summary: "Set the job's reminder (9:00 on the date in the user's time zone)",
        params: jobParams,
        body: setReminderInputSchema,
        response: { 200: reminderSchema, ...errors },
      },
    },
    (request) => reminders.set(currentUserId(request), request.params.id, request.body),
  );

  routes.delete(
    '/api/v1/jobs/:id/reminder',
    {
      schema: {
        tags,
        security,
        summary: "Cancel the job's pending reminder",
        params: jobParams,
        response: { 204: z.null(), ...errors },
      },
    },
    async (request, reply) => {
      await reminders.clear(currentUserId(request), request.params.id);
      return reply.status(204).send(null);
    },
  );
}

/** The extension's notification check (ADR 0019). */
function notificationRoutes(routes: Routes, reminders: RemindersService): void {
  routes.get(
    '/api/v1/reminders/notifications',
    {
      schema: {
        tags,
        security,
        summary: 'Reminders sent in the last 7 days that the extension has not shown',
        response: { 200: reminderNotificationListSchema, 401: problemSchema },
      },
    },
    (request) => reminders.notifications(currentUserId(request)),
  );

  routes.post(
    '/api/v1/reminders/:id/notified',
    {
      schema: {
        tags,
        security,
        summary: 'Record that the extension showed the notification',
        params: reminderParams,
        response: { 204: z.null(), ...errors },
      },
    },
    async (request, reply) => {
      await reminders.markNotified(currentUserId(request), request.params.id);
      return reply.status(204).send(null);
    },
  );
}

export function registerReminderRoutes(app: FastifyInstance, reminders: RemindersService): void {
  const routes = app.withTypeProvider<ZodTypeProvider>();
  jobReminderRoutes(routes, reminders);
  notificationRoutes(routes, reminders);
}
