package br.com.concursosimulator.examdiagnosis.application;

import br.com.concursosimulator.examdiagnosis.domain.ExamImage;
import java.util.Objects;

/** Imagem referenciada por uma questão, com a descrição acessível dessa referência. */
public record ImageContent(ExamImage image, String description) {
    public ImageContent {
        Objects.requireNonNull(image);
        Objects.requireNonNull(description);
    }
}
