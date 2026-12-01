/** The schemas behind the web forms, so that client and server apply the same rules. */
export * from './schemas/auth';
export { updateProfileSchema, type UpdateProfileInput } from './schemas/profile';
export { createCommentSchema, createPostSchema } from './schemas/post';
