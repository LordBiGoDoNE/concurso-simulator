package br.com.concursosimulator.examdiagnosis.domain;

import java.util.Objects;

/** Foto original de uma página da prova enviada no pacote (D3): uma por página, PNG ou JPEG de até 1 MiB. */
public record PagePhoto(int page, ExamImage image) {
    public PagePhoto {
        ExamQuestion.requirePage(page);
        Objects.requireNonNull(image);
    }

    public SourcePhoto source() {
        return new SourcePhoto(page, image.sha256());
    }
}
