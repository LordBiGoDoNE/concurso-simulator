package br.com.concursosimulator.examdiagnosis.domain;

import java.util.HashSet;
import java.util.List;
import java.util.Objects;

/** Bloco de texto da prova: texto não vazio ou pelo menos uma imagem (até 8). */
public record ExamText(String text, List<ImageRef> images) {
    public static final int STATEMENT_MAX = 20_000, ALTERNATIVE_MAX = 10_000, IMAGES_PER_BLOCK = 8;

    public ExamText {
        Objects.requireNonNull(text);
        images = List.copyOf(Objects.requireNonNull(images));
        if (text.isBlank() && images.isEmpty()) throw new IllegalArgumentException("Bloco sem texto nem imagem");
        if (images.size() > IMAGES_PER_BLOCK) throw new IllegalArgumentException("Imagens demais no bloco");
        if (new HashSet<>(images.stream().map(ImageRef::sha256).toList()).size() != images.size())
            throw new IllegalArgumentException("Imagem repetida no bloco");
    }

    public static ExamText of(String text, List<ImageRef> images, int maximum, String field) {
        return new ExamText(TextRules.content(text, maximum, field), images);
    }
}
