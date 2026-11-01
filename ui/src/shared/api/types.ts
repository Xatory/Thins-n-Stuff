export type Thing = {
  id: number;
  name: string;
  description: string;
  storedIn: number | null;
  storedInName: string | null;
  isContainer: boolean;
  childCount: number;
  photoCount: number;
  cover: string | null;
};

export type Photo = {
  id: number;
  itemId: number;
  fileName: string;
  description: string;
};

export type ThingDetails = {
  thing: Thing;
  photos: Photo[];
  children: Thing[];
  ancestors: { id: number; name: string }[];
};

export type ThingInput = {
  name: string;
  description: string;
  isContainer: boolean;
  storedIn: number | null;
};

export type ListParams = {
  search?: string;
  storedIn?: 'root' | number;
  container?: 'all' | 'only';
  sort?: 'id' | 'name';
  order?: 'asc' | 'desc';
};

export const photoUrl = (fileName: string) => `/photos/${fileName}`;
