export interface KeyTable {
  [key: string]: {
    [key: string]: [string, string | null]
  }
}