type Validate = (data: unknown) => unknown;

/**
 * Stands in for "@tanstack/react-start". A server function needs its compiler and runtime.
 * Here it is what the server does with one: validate the input, then run the handler.
 */
const serverFn = (validate: Validate = (data) => data) => ({
  validator: serverFn,
  inputValidator: serverFn,
  handler: (run: (ctx: { data: unknown }) => unknown) => async (options?: { data: unknown }) =>
    run({ data: validate(options?.data) }),
});

export const createServerFn = () => serverFn();
