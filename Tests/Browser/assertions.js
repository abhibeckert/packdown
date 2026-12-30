export function assert(condition, message = 'Expected a truthy value') {
    if (!condition) throw new Error(message);
}

export function equal(actual, expected, message = 'Values differ') {
    if (!Object.is(actual, expected)) {
        throw new Error(`${message}\nExpected: ${JSON.stringify(expected)}\nActual: ${JSON.stringify(actual)}`);
    }
}
