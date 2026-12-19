import 'fake-indexeddb/auto'
import { poolStoreTests, probeStoreTests } from './storeTests'
import { createWebStore } from './web'

const create = () => createWebStore(crypto.randomUUID())
probeStoreTests(create)
poolStoreTests(create)
