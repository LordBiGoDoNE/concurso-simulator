package br.com.concursosimulator.examdiagnosis.domain;

import java.util.regex.Pattern;

/** Regras de texto do pacote taken-exam-package/v1 (D3), sem normalização lossy. */
final class TextRules {
    static final Pattern KEY = Pattern.compile("[a-z0-9][a-z0-9-]{0,63}");
    static final Pattern SHA256 = Pattern.compile("[0-9a-f]{64}");
    static final int NAME_MAX = 200;

    private TextRules() {}

    /** Texto possivelmente vazio: sem controles (exceto \n e \t) e sem UTF-16 malformado. */
    static String content(String value, int maximum, String field) {
        if (value == null || value.length() > maximum) throw new IllegalArgumentException(field + " inválido");
        for (int i = 0; i < value.length(); i++) {
            char c = value.charAt(i);
            if (Character.isHighSurrogate(c)) {
                if (i + 1 >= value.length() || !Character.isLowSurrogate(value.charAt(++i)))
                    throw new IllegalArgumentException(field + " contém UTF-16 malformado");
            } else if (Character.isLowSurrogate(c)) {
                throw new IllegalArgumentException(field + " contém UTF-16 malformado");
            } else if (Character.isISOControl(c) && c != '\n' && c != '\t') {
                throw new IllegalArgumentException(field + " contém caractere de controle");
            }
        }
        return value;
    }

    /** Texto obrigatório e não vazio. */
    static String required(String value, int maximum, String field) {
        if (value == null || value.isBlank()) throw new IllegalArgumentException(field + " obrigatório");
        return content(value, maximum, field);
    }

    static String optional(String value, int maximum, String field) {
        return value == null ? null : required(value, maximum, field);
    }

    static String key(String value, String field) {
        if (value == null || !KEY.matcher(value).matches()) throw new IllegalArgumentException(field + " inválida");
        return value;
    }

    static String sha256(String value) {
        if (value == null || !SHA256.matcher(value).matches()) throw new IllegalArgumentException("SHA-256 inválido");
        return value;
    }
}
