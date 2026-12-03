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

export type ParameterValue = {
  id: number;
  name: string;
};

export type Parameter = {
  id: number;
  name: string;
  values: ParameterValue[];
};

export type ThingParameter = {
  parameterId: number;
  parameterName: string;
  valueId: number;
  valueName: string;
};

export type ThingDetails = {
  thing: Thing;
  photos: Photo[];
  parameters: ThingParameter[];
  children: Thing[];
  ancestors: { id: number; name: string }[];
};

export type ThingInput = {
  name: string;
  description: string;
  isContainer: boolean;
  storedIn: number | null;
  /** параметры, привязываемые при создании: { name, value } по имени */
  parameters?: { name: string; value: string }[];
};

export type ListParams = {
  search?: string;
  storedIn?: 'root' | number;
  container?: 'all' | 'only';
  sort?: 'id' | 'name';
  order?: 'asc' | 'desc';
  /** фильтр по параметрам: '<paramId>:<valueId>[,<valueId>…]' */
  p?: string[];
};

/** Параметр вещи вместе с id самой вещи — как приходит в снимке */
export type ThingParameterRef = ThingParameter & { thingId: number };

/** Полный снимок данных для локальной копии (работа без сервера) */
export type Snapshot = {
  things: Thing[];
  photos: Photo[];
  parameters: Parameter[];
  thingParameters: ThingParameterRef[];
};

export const photoUrl = (fileName: string) => `/photos/${fileName}`;
