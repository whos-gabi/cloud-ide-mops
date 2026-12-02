const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// Check an id from the URL first: Postgres answers a malformed uuid with an error, not "no rows".
export const isUuid = (value: string): boolean => UUID.test(value)
