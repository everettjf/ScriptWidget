import Foundation
import JavaScriptCore
#if canImport(HealthKit)
import HealthKit
#endif

struct ScriptWidgetHealthHistoryOptions {
    let metric: String
    let days: Int
    static let metrics: Set<String> = ["steps", "activeEnergy", "walkingDistance", "water", "bodyMass", "heartRate", "hrvSDNN"]
    init(_ options: [String: Any]) throws {
        try ScriptWidgetSystemOptions.fields(options, ["metric", "days"])
        metric = try ScriptWidgetSystemOptions.text(options["metric"], maximum: 32)
        let n = try ScriptWidgetSystemOptions.number(options["days"] ?? 7, range: 1...31)
        guard Self.metrics.contains(metric), n.rounded() == n else { throw ScriptWidgetSystemServiceError.invalidOptions }; days = Int(n)
    }
}

enum ScriptWidgetRuntimeHealthHistory {
    private static func requireHRVDeclaration(_ context: ScriptWidgetSystemServiceContext) throws {
        guard let manifest = context.state.package.readManifest(),
              manifest.permissions.contains(.health),
              manifest.healthMetrics?.contains("hrvSDNN") == true,
              WidgetRuntimeRequirement.supports("1.11", current: manifest.minimumRuntimeVersion ?? "0.0") else {
            throw ScriptWidgetSystemServiceError.permissionDenied
        }
    }

    static func latest(_ options: [String: Any]) -> ScriptWidgetRuntimePromise {
        ScriptWidgetSystemServices.perform(.health, grant: false) { context, finish in
            try ScriptWidgetSystemOptions.fields(options, ["metric", "lookbackDays"])
            guard try ScriptWidgetSystemOptions.text(options["metric"], maximum: 32) == "hrvSDNN" else {
                throw ScriptWidgetSystemServiceError.invalidOptions
            }
            let days = try ScriptWidgetSystemOptions.number(options["lookbackDays"] ?? 31, range: 1...31)
            guard days.rounded() == days else { throw ScriptWidgetSystemServiceError.invalidOptions }
            try requireHRVDeclaration(context)
            #if canImport(HealthKit) && !os(macOS)
            guard HKHealthStore.isHealthDataAvailable(),
                  let type = HKObjectType.quantityType(forIdentifier: .heartRateVariabilitySDNN) else {
                throw ScriptWidgetSystemServiceError.unavailable
            }
            let now = Date()
            let start = now.addingTimeInterval(-days * 86_400)
            let predicate = HKQuery.predicateForSamples(withStart: start, end: now, options: .strictEndDate)
            let store = HKHealthStore()
            let cancellation = ScriptWidgetQueryCancellation(session: context.state.executionSession)
            let query = HKSampleQuery(sampleType: type, predicate: predicate, limit: 1,
                                      sortDescriptors: [NSSortDescriptor(key: HKSampleSortIdentifierEndDate, ascending: false)]) { _, samples, error in
                cancellation.complete()
                guard error == nil else { finish(.failure(ScriptWidgetSystemServiceError.unavailable)); return }
                guard let sample = samples?.first as? HKQuantitySample else {
                    finish(.success(["metric": "hrvSDNN", "value": NSNull(), "unit": "ms", "hasSamples": false, "start": "", "end": ""]))
                    return
                }
                let value = sample.quantity.doubleValue(for: .secondUnit(with: .milli))
                guard value.isFinite, value >= 0 else { finish(.failure(ScriptWidgetSystemServiceError.unavailable)); return }
                let formatter = ISO8601DateFormatter(); formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
                finish(.success(["metric": "hrvSDNN", "value": value, "unit": "ms", "hasSamples": true,
                                 "start": formatter.string(from: sample.startDate), "end": formatter.string(from: sample.endDate)]))
            }
            guard cancellation.install({ store.stop(query) }) else { throw ScriptWidgetSystemServiceError.unavailable }
            store.execute(query)
            #else
            _ = context; throw ScriptWidgetSystemServiceError.unavailable
            #endif
        }
    }

    static func read(_ options: [String: Any]) -> ScriptWidgetRuntimePromise {
        ScriptWidgetSystemServices.perform(.health, grant: false) { context, finish in
            let value = try ScriptWidgetHealthHistoryOptions(options)
            if value.metric == "hrvSDNN" { try requireHRVDeclaration(context) }
            #if canImport(HealthKit) && !os(macOS)
            guard HKHealthStore.isHealthDataAvailable() else { throw ScriptWidgetSystemServiceError.unavailable }
            let identifier: HKQuantityTypeIdentifier
            let unit: HKUnit
            let aggregation: HKStatisticsOptions
            switch value.metric {
            case "steps": identifier = .stepCount; unit = .count(); aggregation = .cumulativeSum
            case "activeEnergy": identifier = .activeEnergyBurned; unit = .kilocalorie(); aggregation = .cumulativeSum
            case "walkingDistance": identifier = .distanceWalkingRunning; unit = .meter(); aggregation = .cumulativeSum
            case "water": identifier = .dietaryWater; unit = .literUnit(with: .milli); aggregation = .cumulativeSum
            case "bodyMass": identifier = .bodyMass; unit = .gramUnit(with: .kilo); aggregation = .discreteAverage
            case "hrvSDNN": identifier = .heartRateVariabilitySDNN; unit = .secondUnit(with: .milli); aggregation = .discreteAverage
            default: identifier = .heartRate; unit = HKUnit.count().unitDivided(by: .minute()); aggregation = .discreteAverage
            }
            let store = HKHealthStore()
            var calendar = Calendar(identifier: .gregorian); calendar.timeZone = .current
            let today = calendar.startOfDay(for: Date())
            let start = calendar.date(byAdding: .day, value: 1 - value.days, to: today)!
            let end = Date()
            let query = HKStatisticsCollectionQuery(quantityType: HKObjectType.quantityType(forIdentifier: identifier)!, quantitySamplePredicate: HKQuery.predicateForSamples(withStart: start, end: end), options: aggregation, anchorDate: start, intervalComponents: DateComponents(day: 1))
            let cancellation = ScriptWidgetQueryCancellation(session: context.state.executionSession)
            query.initialResultsHandler = { _, collection, error in
                cancellation.complete()
                guard error == nil, let collection else { finish(.failure(ScriptWidgetSystemServiceError.unavailable)); return }
                var rows: [[String: Any]] = []
                collection.enumerateStatistics(from: start, to: end) { stat, _ in
                    let quantity = aggregation == .cumulativeSum ? stat.sumQuantity() : stat.averageQuantity()
                    let n = quantity?.doubleValue(for: unit)
                    let readable = n.flatMap { $0.isFinite && $0 >= 0 ? $0 : nil }
                    let parts = calendar.dateComponents([.year, .month, .day], from: stat.startDate)
                    rows.append(["date": String(format: "%04d-%02d-%02d", parts.year!, parts.month!, parts.day!), "value": readable as Any? ?? NSNull(), "hasSamples": readable != nil])
                }
                guard rows.count <= value.days else { finish(.failure(ScriptWidgetSystemServiceError.limitExceeded)); return }
                finish(.success(["metric": value.metric, "unit": value.metric == "hrvSDNN" ? "ms" : unit.unitString, "aggregation": aggregation == .cumulativeSum ? "sum" : "average", "timeZone": calendar.timeZone.identifier, "items": rows]))
            }
            guard cancellation.install({ store.stop(query) }) else { throw ScriptWidgetSystemServiceError.unavailable }
            store.execute(query)
            #else
            _ = context; _ = value; throw ScriptWidgetSystemServiceError.unavailable
            #endif
        }
    }
}
