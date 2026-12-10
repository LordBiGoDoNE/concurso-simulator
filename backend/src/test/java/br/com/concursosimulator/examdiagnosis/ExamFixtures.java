package br.com.concursosimulator.examdiagnosis;

import br.com.concursosimulator.examdiagnosis.domain.*;
import br.com.concursosimulator.questionbank.domain.Discipline;
import br.com.concursosimulator.questionbank.domain.TargetRole;
import br.com.concursosimulator.questionbank.domain.Topic;
import java.time.Instant;
import java.time.LocalDate;
import java.util.*;

/** Dados sintéticos das provas realizadas: nada aqui reproduz prova real. */
public final class ExamFixtures {
    public static final UUID OWNER = UUID.fromString("00000000-0000-4000-8000-0000000000a1");
    public static final Instant NOW = Instant.parse("2026-12-09T12:00:00Z");
    public static final String DIGEST = "a".repeat(64);

    private ExamFixtures() {}

    public static ExamMetadata metadata(String key) {
        return new ExamMetadata(
                key,
                "Prova sintética",
                "Concurso Exemplo 01/2026",
                "Banca Exemplo",
                2026,
                "Secretário de Escola",
                LocalDate.of(2026, 11, 29),
                TargetRole.SCHOOL_SECRETARY,
                AnswerKeySource.UNOFFICIAL,
                "Gabarito resolvido sem fonte oficial.");
    }

    public static ExamCatalog catalog() {
        return new ExamCatalog(
                List.of(
                        new ExamDiscipline("portugues", "Língua Portuguesa", Discipline.PORTUGUESE),
                        new ExamDiscipline("legislacao-local", "Legislação Municipal", null)),
                List.of(
                        new ExamSubject("concordancia", "portugues", "Concordância", Topic.P07),
                        new ExamSubject("crase", "portugues", "Crase", Topic.P10),
                        new ExamSubject("estatuto-municipal", "legislacao-local", "Estatuto do servidor", null)));
    }

    public static ExamText text(String value) {
        return new ExamText(value);
    }

    public static List<Alternative> alternatives(String... letters) {
        return Arrays.stream(letters)
                .map(l -> new Alternative(Letter.of(l), text("Alternativa " + l)))
                .toList();
    }

    public static MarkedAnswer marked(String... letters) {
        return new MarkedAnswer(Arrays.stream(letters).map(Letter::of).toList());
    }

    public static AnswerKey key(String letter) {
        return letter == null ? AnswerKey.voided() : AnswerKey.of(Letter.of(letter));
    }

    public static ExamQuestion question(int number, String subject, String answer, String... marked) {
        return ExamQuestion.create(
                UUID.nameUUIDFromBytes(("q" + number).getBytes()),
                number,
                subject,
                null,
                null,
                null,
                text("Enunciado " + number),
                alternatives("A", "B", "C", "D"),
                key(answer),
                marked(marked),
                null,
                List.of(),
                null);
    }

    /** 6 questões: 2 certas, 1 errada, 1 branco, 1 dupla marcação, 1 anulada pela banca. */
    public static List<ExamQuestion> questions() {
        return List.of(
                question(1, "concordancia", "A", "A"),
                question(2, "concordancia", "B", "C"),
                question(3, "crase", "C", "C"),
                question(4, "crase", "D"),
                question(5, "estatuto-municipal", "A", "A", "B"),
                question(6, "estatuto-municipal", null, "D"));
    }

    public static TakenExam exam() {
        return TakenExam.create(
                UUID.fromString("00000000-0000-4000-8000-0000000000e1"),
                OWNER,
                metadata("prova-exemplo"),
                new PackageDigest(DIGEST),
                NOW,
                catalog(),
                questions(),
                List.of());
    }
}
