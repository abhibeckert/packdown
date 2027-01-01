// Standalone JSON lexer; byte offsets refer to original UTF-8, never reserialised JSON.
// The browser is responsible only for DOM presentation.
@_cdecl("packdown_allocate")
func packdownAllocate(_ count: Int32) -> UnsafeMutableRawPointer {
    UnsafeMutableRawPointer.allocate(byteCount: max(1, Int(count)), alignment: 8)
}

@_cdecl("packdown_free")
func packdownFree(_ pointer: UnsafeMutableRawPointer) {
    pointer.deallocate()
}

// Return a compact token with its start and exclusive end in the original bytes.
// The low two bits identify number (0), string (1), structure (2) or keyword (3).
@_cdecl("packdown_next_token")
func packdownNextToken(_ pointer: UnsafePointer<UInt8>, _ count: Int32, _ offset: Int32) -> UInt64 {
    guard offset >= 0, offset < count else { return 0 }
    let end = Int(count)
    var i = Int(offset)
    func digit(_ c: UInt8) -> Bool { c >= 48 && c <= 57 }
    while i < end {
        let begin = i
        let c = pointer[i]
        if c == 34 {
            i += 1
            while i < end {
                let d = pointer[i]
                i += 1
                if d == 34 {
                    return (UInt64(begin) << 32) | (UInt64(i) << 2) | 1
                }
                if d == 92, i < end { i += 1 }
                else if d < 32 { return 0 }
            }
            return 0
        }
        if c == 123 || c == 125 || c == 91 || c == 93 || c == 58 || c == 44 {
            return (UInt64(begin) << 32) | (UInt64(i + 1) << 2) | 2
        }
        // JSON keywords occur only outside strings. Check exact bytes so
        // the lexer does not mistake partial text for a keyword.
        var keywordLength = 0
        if end - i >= 4 {
            if c == 116 && pointer[i+1] == 114 && pointer[i+2] == 117 && pointer[i+3] == 101 {
                keywordLength = 4
            } else if c == 110 && pointer[i+1] == 117 && pointer[i+2] == 108 && pointer[i+3] == 108 {
                keywordLength = 4
            } else if end - i >= 5 && c == 102 && pointer[i+1] == 97 && pointer[i+2] == 108 && pointer[i+3] == 115 && pointer[i+4] == 101 {
                keywordLength = 5
            }
        }
        if keywordLength != 0 {
            return (UInt64(begin) << 32) | (UInt64(i + keywordLength) << 2) | 3
        }
        if c == 45 || digit(c) {
            i += 1
            while i < end {
                let d = pointer[i]
                if digit(d) || d == 46 || d == 69 || d == 101 || d == 43 || d == 45 { i += 1 }
                else { break }
            }
            return (UInt64(begin) << 32) | (UInt64(i) << 2)
        }
        i += 1
    }
    return 0
}

// Scan a JSON string's original UTF-8 bytes. CRLF and valid UTF-16
// surrogate pairs are single presentation tokens, but retain their full ranges.
func hex4(_ pointer: UnsafePointer<UInt8>, _ start: Int, _ end: Int) -> UInt32? {
    guard start + 4 <= end else { return nil }
    var result: UInt32 = 0
    for index in start..<(start + 4) {
        let byte = pointer[index]
        let value: UInt8
        if byte >= 48 && byte <= 57 { value = byte - 48 }
        else if byte >= 65 && byte <= 70 { value = byte - 55 }
        else if byte >= 97 && byte <= 102 { value = byte - 87 }
        else { return nil }
        result = (result << 4) | UInt32(value)
    }
    return result
}

@_cdecl("packdown_next_escape")
func packdownNextEscape(_ pointer: UnsafePointer<UInt8>, _ end: Int32, _ offset: Int32) -> UInt64 {
    guard offset >= 0, offset < end else { return 0 }
    var i = Int(offset)
    let limit = Int(end)
    while i + 1 < limit {
        if pointer[i] == 92 {
            let next = pointer[i + 1]
            var length = 2
            if next == 114 && i + 3 < limit && pointer[i + 2] == 92 && pointer[i + 3] == 110 {
                length = 4
            } else if next == 117, let high = hex4(pointer, i + 2, limit) {
                length = 6
                if high >= 0xD800 && high <= 0xDBFF, i + 11 < limit,
                   pointer[i + 6] == 92, pointer[i + 7] == 117,
                   let low = hex4(pointer, i + 8, limit), low >= 0xDC00 && low <= 0xDFFF {
                    length = 12
                }
            }
            return (UInt64(i) << 32) | UInt64(i + length)
        }
        i += 1
    }
    return 0
}

// A displayable scalar. Keep invalid surrogate escapes and non-visible
// control/directional characters literal instead of silently hiding them.
@_cdecl("packdown_unicode_scalar")
func packdownUnicodeScalar(_ pointer: UnsafePointer<UInt8>, _ start: Int32, _ end: Int32) -> Int32 {
    guard start >= 0, end - start == 6 || end - start == 12,
          let first = hex4(pointer, Int(start) + 2, Int(end)) else { return -1 }
    var scalar = first
    if first >= 0xD800 && first <= 0xDFFF {
        guard first <= 0xDBFF, end - start == 12,
              let low = hex4(pointer, Int(start) + 8, Int(end)), low >= 0xDC00 && low <= 0xDFFF else { return -1 }
        scalar = 0x10000 + ((first - 0xD800) << 10) + low - 0xDC00
    }
    if scalar < 0x20 || (scalar >= 0x7F && scalar <= 0x9F) ||
       (scalar >= 0x2028 && scalar <= 0x202E) || (scalar >= 0x2066 && scalar <= 0x2069) ||
       scalar == 0x200E || scalar == 0x200F || scalar == 0x061C { return -1 }
    return Int32(scalar)
}
