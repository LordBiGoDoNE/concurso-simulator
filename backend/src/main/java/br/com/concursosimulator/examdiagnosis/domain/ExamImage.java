package br.com.concursosimulator.examdiagnosis.domain;

import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.Arrays;
import java.util.HexFormat;
import java.util.Objects;

/** Conteúdo da foto de página da prova (PNG ou JPEG), conferido por magic bytes e SHA-256. Até 1 MiB. */
public final class ExamImage {
    public static final int MAX_BYTES = 1024 * 1024;

    public enum MediaType {
        PNG("image/png"),
        JPEG("image/jpeg");

        private final String value;

        MediaType(String value) {
            this.value = value;
        }

        public String value() {
            return value;
        }

        public static MediaType fromValue(String value) {
            for (var type : values()) if (type.value.equals(value)) return type;
            throw new IllegalArgumentException("Tipo de imagem não aceito");
        }
    }

    private static final byte[] PNG_SIGNATURE = {(byte) 0x89, 'P', 'N', 'G', '\r', '\n', 0x1a, '\n'};

    private final String sha256;
    private final MediaType mediaType;
    private final byte[] bytes;

    public ExamImage(String sha256, MediaType mediaType, byte[] bytes) {
        this.sha256 = TextRules.sha256(sha256);
        this.mediaType = Objects.requireNonNull(mediaType);
        Objects.requireNonNull(bytes);
        if (bytes.length == 0 || bytes.length > MAX_BYTES)
            throw new IllegalArgumentException("Tamanho da imagem inválido");
        if (!matchesSignature(mediaType, bytes))
            throw new IllegalArgumentException("Conteúdo da imagem não corresponde ao tipo");
        if (!sha256Of(bytes).equals(sha256)) throw new IllegalArgumentException("SHA-256 da imagem não confere");
        this.bytes = bytes.clone();
    }

    static boolean matchesSignature(MediaType type, byte[] bytes) {
        return switch (type) {
            case PNG ->
                bytes.length >= PNG_SIGNATURE.length
                        && Arrays.equals(Arrays.copyOf(bytes, PNG_SIGNATURE.length), PNG_SIGNATURE);
            case JPEG ->
                bytes.length >= 3
                        && (bytes[0] & 0xff) == 0xff
                        && (bytes[1] & 0xff) == 0xd8
                        && (bytes[2] & 0xff) == 0xff;
        };
    }

    public static String sha256Of(byte[] bytes) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    public String sha256() {
        return sha256;
    }

    public MediaType mediaType() {
        return mediaType;
    }

    public int size() {
        return bytes.length;
    }

    public byte[] bytes() {
        return bytes.clone();
    }
}
