export interface ApiProblem {
  detail?: string;
  message?: string;
}

export type ApiRequest = <T>(path: string, options?: RequestInit) => Promise<T>;

export interface PagedResult<T> {
  items: T[];
  total: number;
}
