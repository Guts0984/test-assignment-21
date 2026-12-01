import type { components } from './schema';

type Schemas = components['schemas'];

export type PostCard = Schemas['PostCardDto_Output'];
export type PostPage = Schemas['PostPageDto_Output'];
export type PostState = Schemas['PostStateDto_Output']['items'][number];
export type UserSummary = PostCard['author'];
export type Me = Schemas['MeDto_Output'];
export type Profile = Schemas['ProfileDto_Output'];
export type Comment = Schemas['CommentDto_Output'];
export type Notification = Schemas['NotificationPageDto_Output']['items'][number];
export type ExportInfo = Schemas['ExportDto_Output'];
