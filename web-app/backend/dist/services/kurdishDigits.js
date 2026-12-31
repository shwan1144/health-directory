const KURDISH_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
export function toKurdishDigits(input) {
    if (!input)
        return input;
    let out = '';
    for (let i = 0; i < input.length; i++) {
        const code = input.charCodeAt(i);
        if (code >= 48 && code <= 57) {
            out += KURDISH_DIGITS[code - 48];
        }
        else if (code >= 0x06f0 && code <= 0x06f9) {
            out += KURDISH_DIGITS[code - 0x06f0];
        }
        else {
            out += input[i];
        }
    }
    return out;
}
export function toAsciiDigits(input) {
    if (!input)
        return input;
    let out = '';
    for (let i = 0; i < input.length; i++) {
        const code = input.charCodeAt(i);
        if (code >= 0x0660 && code <= 0x0669) {
            out += String(code - 0x0660);
        }
        else if (code >= 0x06f0 && code <= 0x06f9) {
            out += String(code - 0x06f0);
        }
        else {
            out += input[i];
        }
    }
    return out;
}
//# sourceMappingURL=kurdishDigits.js.map