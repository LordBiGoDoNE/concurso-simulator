package br.com.concursosimulator.examdiagnosis.domain;

import java.util.HashSet;
import java.util.List;
import java.util.Objects;

/**
 * Bloco de texto da prova: texto não vazio ou pelo menos uma imagem (até 8). O construtor canônico aplica as regras
 * de texto de D3 (sem controles exceto quebra de linha e tabulação, sem UTF-16 malformado) e o teto geral {@link #STATEMENT_MAX}; o
 * máximo por papel é conferido por quem usa o bloco ({@link Alternative}, {@link ExamQuestion}).
 */
public record ExamText(String text, List<ImageRef> images) {
    public static final int STATEMENT_MAX = 20_000, ALTERNATIVE_MAX = 10_000, IMAGES_PER_BLOCK = 8;

    public ExamText {
        TextRules.content(Objects.requireNonNull(text), STATEMENT_MAX, "Texto do bloco");
        images = List.copyOf(Objects.requireNonNull(images));
        if (TextRules.isBlank(text) && images.isEmpty())
            throw new IllegalArgumentException("Bloco sem texto nem imagem");
        if (images.size() > IMAGES_PER_BLOCK) throw new IllegalArgumentException("Imagens demais no bloco");
        if (new HashSet<>(images.stream().map(ImageRef::sha256).toList()).size() != images.size())
            throw new IllegalArgumentException("Imagem repetida no bloco");
    }

    /** Recusa o bloco quando o texto passa do máximo do papel em que é usado. */
    ExamText requireAtMost(int maximum, String field) {
        if (text.length() > maximum) throw new IllegalArgumentException(field + " inválido");
        return this;
    }

    public static ExamText of(String text, List<ImageRef> images, int maximum, String field) {
        return new ExamText(TextRules.content(text, maximum, field), images);
    }
}
