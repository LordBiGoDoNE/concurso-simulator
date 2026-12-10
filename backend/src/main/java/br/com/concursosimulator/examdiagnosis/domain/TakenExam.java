package br.com.concursosimulator.examdiagnosis.domain;

import java.time.Instant;
import java.util.*;

/**
 * Raiz da prova realizada importada por uma conta (D3). Imutável: correção de gabarito é exclusão e nova
 * importação. Imagens só acompanham a raiz na importação; leituras usam projeções da aplicação.
 */
public final class TakenExam {
    public static final int MAX_QUESTIONS = 200, MAX_IMAGES = 120, MAX_IMAGE_BYTES_TOTAL = 8 * 1024 * 1024;

    private final UUID id;
    private final UUID owner;
    private final ExamMetadata metadata;
    private final PackageDigest digest;
    private final Instant importedAt;
    private final ExamCatalog catalog;
    private final List<ExamQuestion> questions;
    private final List<ExamImage> images;

    private TakenExam(
            UUID id,
            UUID owner,
            ExamMetadata metadata,
            PackageDigest digest,
            Instant importedAt,
            ExamCatalog catalog,
            List<ExamQuestion> questions,
            List<ExamImage> images) {
        this.id = Objects.requireNonNull(id);
        this.owner = Objects.requireNonNull(owner);
        this.metadata = Objects.requireNonNull(metadata);
        this.digest = Objects.requireNonNull(digest);
        this.importedAt = Objects.requireNonNull(importedAt);
        this.catalog = Objects.requireNonNull(catalog);
        this.questions = questions.stream()
                .sorted(Comparator.comparingInt(ExamQuestion::number))
                .toList();
        this.images = List.copyOf(images);
    }

    public static TakenExam create(
            UUID id,
            UUID owner,
            ExamMetadata metadata,
            PackageDigest digest,
            Instant importedAt,
            ExamCatalog catalog,
            List<ExamQuestion> questions,
            List<ExamImage> images) {
        if (questions.isEmpty() || questions.size() > MAX_QUESTIONS)
            throw new IllegalArgumentException("Quantidade de questões inválida");
        if (catalog.disciplines().isEmpty() || catalog.disciplines().size() > ExamCatalog.MAX_DISCIPLINES)
            throw new IllegalArgumentException("Quantidade de disciplinas inválida");
        if (catalog.subjects().isEmpty() || catalog.subjects().size() > ExamCatalog.MAX_SUBJECTS)
            throw new IllegalArgumentException("Quantidade de assuntos inválida");
        var numbers = new HashSet<Integer>();
        var questionIds = new HashSet<UUID>();
        var usedSubjects = new HashSet<String>();
        var referenced = new HashSet<String>();
        for (var q : questions) {
            if (!numbers.add(q.number())) throw new IllegalArgumentException("Número repetido: " + q.number());
            if (!questionIds.add(q.id())) throw new IllegalArgumentException("Identificador de questão repetido");
            if (catalog.subject(q.subjectKey()).isEmpty())
                throw new IllegalArgumentException("Assunto não declarado: " + q.subjectKey());
            usedSubjects.add(q.subjectKey());
            referenced.addAll(q.imageShas());
        }
        for (var s : catalog.subjects())
            if (!usedSubjects.contains(s.key())) throw new IllegalArgumentException("Assunto sem questão: " + s.key());
        var usedDisciplines = new HashSet<String>();
        catalog.subjects().forEach(s -> usedDisciplines.add(s.disciplineKey()));
        for (var d : catalog.disciplines())
            if (!usedDisciplines.contains(d.key()))
                throw new IllegalArgumentException("Disciplina sem assunto: " + d.key());
        if (images.size() > MAX_IMAGES) throw new IllegalArgumentException("Imagens demais");
        var shas = new HashSet<String>();
        long total = 0;
        for (var image : images) {
            if (!shas.add(image.sha256())) throw new IllegalArgumentException("Imagem repetida");
            total += image.size();
        }
        if (total > MAX_IMAGE_BYTES_TOTAL) throw new IllegalArgumentException("Imagens excedem o total permitido");
        if (!shas.equals(referenced)) throw new IllegalArgumentException("Imagens e referências não correspondem");
        return new TakenExam(id, owner, metadata, digest, importedAt, catalog, questions, images);
    }

    public UUID id() {
        return id;
    }

    public UUID owner() {
        return owner;
    }

    public ExamMetadata metadata() {
        return metadata;
    }

    public PackageDigest digest() {
        return digest;
    }

    public Instant importedAt() {
        return importedAt;
    }

    public ExamCatalog catalog() {
        return catalog;
    }

    public List<ExamQuestion> questions() {
        return questions;
    }

    public List<ExamImage> images() {
        return images;
    }

    /** Resultado da prova pelo diagnóstico (sem novas tentativas: elas não mudam a prova). */
    public ExamDiagnosis diagnosis() {
        return ExamDiagnosis.calculate(
                catalog,
                questions.stream()
                        .map(q -> new ExamDiagnosis.Evidence(
                                id,
                                q.subjectKey(),
                                q.outcome(),
                                NotebookStatus.of(q.outcome(), List.of()),
                                q.markedIncludesKey().orElse(false)))
                        .toList());
    }
}
