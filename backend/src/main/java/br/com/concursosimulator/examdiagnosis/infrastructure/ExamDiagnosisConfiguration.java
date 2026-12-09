package br.com.concursosimulator.examdiagnosis.infrastructure;

import br.com.concursosimulator.examdiagnosis.application.TakenExamUseCases;
import br.com.concursosimulator.examdiagnosis.application.port.TakenExamPackageReader;
import br.com.concursosimulator.examdiagnosis.application.port.TakenExamStore;
import br.com.concursosimulator.examdiagnosis.infrastructure.importing.TakenExamPackageValidator;
import java.time.Clock;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/** Wiring das provas realizadas: casos de uso em Java puro, portas implementadas na infraestrutura. */
@Configuration
public class ExamDiagnosisConfiguration {
    @Bean
    TakenExamPackageReader takenExamPackageReader() {
        return new TakenExamPackageValidator();
    }

    @Bean
    TakenExamUseCases takenExamUseCases(TakenExamStore store, TakenExamPackageReader reader, Clock clock) {
        return new TakenExamUseCases(store, reader, clock);
    }
}
