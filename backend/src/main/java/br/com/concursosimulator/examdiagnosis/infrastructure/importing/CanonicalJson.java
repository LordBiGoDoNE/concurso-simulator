package br.com.concursosimulator.examdiagnosis.infrastructure.importing;

import java.math.BigInteger;
import java.nio.charset.StandardCharsets;
import java.util.*;

/**
 * JSON canônico do digest, idêntico a {@code json.dumps(valor, ensure_ascii=False, sort_keys=True,
 * separators=(",", ":"))} do Python: chaves em ordem de código, sem espaços, UTF-8 sem escape de não ASCII; só
 * aspas, barra invertida e os controles U+0000–U+001F são escapados (barra invertida seguida de b, f, n, r, t, ou de u e quatro hexadecimais minúsculos).
 */
final class CanonicalJson {
    private CanonicalJson() {}

    /** Ordem de código (Python), não de unidades UTF-16 (String.compareTo). */
    static final Comparator<String> CODE_POINT_ORDER = (a, b) -> {
        int i = 0, j = 0;
        while (i < a.length() && j < b.length()) {
            int x = a.codePointAt(i), y = b.codePointAt(j);
            if (x != y) return Integer.compare(x, y);
            i += Character.charCount(x);
            j += Character.charCount(y);
        }
        return Integer.compare(a.length() - i, b.length() - j);
    };

    static byte[] bytes(Object value) {
        var out = new StringBuilder();
        write(value, out);
        return out.toString().getBytes(StandardCharsets.UTF_8);
    }

    private static void write(Object value, StringBuilder out) {
        switch (value) {
            case null -> out.append("null");
            case String s -> string(s, out);
            case Boolean b -> out.append(b ? "true" : "false");
            case Integer n -> out.append(n);
            case Long n -> out.append(n);
            case BigInteger n -> out.append(n);
            case Map<?, ?> map -> {
                var keys = new ArrayList<String>();
                for (var key : map.keySet()) keys.add((String) key);
                keys.sort(CODE_POINT_ORDER);
                out.append('{');
                for (int i = 0; i < keys.size(); i++) {
                    if (i > 0) out.append(',');
                    string(keys.get(i), out);
                    out.append(':');
                    write(map.get(keys.get(i)), out);
                }
                out.append('}');
            }
            case List<?> list -> {
                out.append('[');
                for (int i = 0; i < list.size(); i++) {
                    if (i > 0) out.append(',');
                    write(list.get(i), out);
                }
                out.append(']');
            }
            default -> throw new IllegalArgumentException("Valor fora do JSON canônico");
        }
    }

    private static void string(String s, StringBuilder out) {
        out.append('"');
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            switch (c) {
                case '"' -> out.append("\\\"");
                case '\\' -> out.append("\\\\");
                case '\n' -> out.append("\\n");
                case '\r' -> out.append("\\r");
                case '\t' -> out.append("\\t");
                case '\b' -> out.append("\\b");
                case '\f' -> out.append("\\f");
                default -> {
                    if (c < 0x20) out.append(String.format("\\u%04x", (int) c));
                    else out.append(c);
                }
            }
        }
        out.append('"');
    }
}
