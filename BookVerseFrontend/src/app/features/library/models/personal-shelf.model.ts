import { Book } from '../../books/models/book.model';
import { StoryDetailResponse } from '../../stories/models/story-detail-response';
import { ReadingStatus } from './library-book.model';

export interface ShelfBook { book: Pick<Book, 'idExternal' | 'title' | 'authors'>; reading: ReadingStatus; }
export interface ShelfStory { story: Pick<StoryDetailResponse, 'idExternal' | 'title' | 'publishedChaptersCount'>; reading: ReadingStatus; }
export interface PersonalShelf { entries: ShelfBook[]; stories: ShelfStory[]; unavailableCount: number; restrictedCount: number; }
